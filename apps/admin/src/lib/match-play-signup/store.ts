import {
	club,
	clubContact,
	contact,
	type Database,
	matchPlaySignup,
	matchPlaySignupEntry,
	matchPlaySignupOption,
	matchPlaySignupSeason,
} from "@mpga/database"
import { type SignupDuplicateMatch, signupWindowStatus } from "@mpga/types"
import { and, eq, inArray, ne } from "drizzle-orm"

import { contactKey } from "../contact-protection"
import { guardReached, pruneGuards, reserveGuards, withDeadlockRetry } from "../request-guard"
import { describeMatches, matchExistingEntries } from "./duplicates"
import type { SignupSubmission } from "./schema"

const HOUR = 60 * 60 * 1000

export interface StoredEntry {
	division: string
	flight: string
	captainName: string
	possibleDuplicate: boolean
}

export type SignupResult =
	| { kind: "stored"; signupId: number; clubName: string; entries: StoredEntry[] }
	/** An exact repeat of a recent submission: report success, store and send nothing. */
	| { kind: "duplicate" }
	| { kind: "needsConfirmation"; matches: SignupDuplicateMatch[] }
	| { kind: "limited" }
	| { kind: "closed" }
	| { kind: "invalid"; error: string }

/**
 * Save a public sign-up. The window, options, duplicate check, rate limits and inserts all run
 * in one transaction, with the club row locked so two sign-ups for the same club are checked
 * one after the other.
 */
export async function storeSignup(
	db: Database,
	data: SignupSubmission,
	ip: string,
	now = new Date(),
): Promise<SignupResult> {
	await pruneGuards(db)
	const exactKey = `signup-exact:${contactKey(
		JSON.stringify([
			data.year,
			data.clubId,
			data.submitterEmail,
			data.entries.map((e) => [e.optionId, e.captainContactId ?? e.captainEmail]).sort(),
		]),
	)}`

	return withDeadlockRetry(() =>
		db.transaction(
			async (tx): Promise<SignupResult> => {
				const [season] = await tx
					.select()
					.from(matchPlaySignupSeason)
					.where(eq(matchPlaySignupSeason.year, data.year))
				if (!season || signupWindowStatus(season, now) !== "open") return { kind: "closed" }

				const optionIds = [...new Set(data.entries.map((e) => e.optionId))]
				const options = await tx
					.select()
					.from(matchPlaySignupOption)
					.where(
						and(
							eq(matchPlaySignupOption.year, data.year),
							inArray(matchPlaySignupOption.id, optionIds),
						),
					)
				const optionById = new Map(options.map((o) => [o.id, o]))
				if (optionById.size !== optionIds.length) {
					return { kind: "invalid", error: "Choose a division and flight for every team." }
				}

				const [clubRow] = await tx
					.select({ id: club.id, name: club.name, archived: club.archived })
					.from(club)
					.where(eq(club.id, data.clubId))
					.for("update")
				if (!clubRow || clubRow.archived) return { kind: "invalid", error: "Choose your club." }

				// Captains picked from the club's list must be that club's contacts; their record supplies
				// the details, so the form never needs (or sees) them.
				const memberIds = [
					...new Set(data.entries.flatMap((e) => (e.captainContactId ? [e.captainContactId] : []))),
				]
				const members = memberIds.length
					? await tx
							.select({
								id: contact.id,
								firstName: contact.firstName,
								lastName: contact.lastName,
								email: contact.email,
								phone: contact.primaryPhone,
							})
							.from(clubContact)
							.innerJoin(contact, eq(contact.id, clubContact.contactId))
							.where(and(eq(clubContact.clubId, data.clubId), inArray(contact.id, memberIds)))
					: []
				const memberById = new Map(members.map((m) => [m.id, m]))
				if (memberIds.some((id) => !memberById.has(id))) {
					return {
						kind: "invalid",
						error: "Choose a captain from your club's list, or enter their details.",
					}
				}
				const captains = data.entries.map((e) => {
					const m = e.captainContactId ? memberById.get(e.captainContactId)! : null
					return m
						? {
								contactId: m.id,
								name: `${m.firstName} ${m.lastName}`.trim(),
								email: m.email ?? "",
								phone: m.phone ?? "",
							}
						: { contactId: null, name: e.captainName, email: e.captainEmail, phone: e.captainPhone }
				})

				// A double-click or refresh: already saved, so answer as if it worked.
				if (await guardReached(tx, exactKey, 1, now)) return { kind: "duplicate" }

				const requested = data.entries.map((e) => optionById.get(e.optionId)!)
				const existing = await tx
					.select({
						id: matchPlaySignupEntry.id,
						division: matchPlaySignupEntry.division,
						flight: matchPlaySignupEntry.flight,
						submittedAt: matchPlaySignup.submittedAt,
					})
					.from(matchPlaySignupEntry)
					.innerJoin(matchPlaySignup, eq(matchPlaySignup.id, matchPlaySignupEntry.signupId))
					.where(
						and(
							eq(matchPlaySignup.year, data.year),
							eq(matchPlaySignup.clubId, data.clubId),
							ne(matchPlaySignupEntry.status, "declined"),
						),
					)
				const matches = matchExistingEntries(requested, existing)
				if (matches.some(Boolean) && !data.confirmDuplicates) {
					return { kind: "needsConfirmation", matches: describeMatches(matches) }
				}

				const guard = await reserveGuards(
					tx,
					[
						{ key: `signup-ip:${contactKey(ip)}`, max: 5, ttl: HOUR },
						{ key: `signup-email:${contactKey(data.submitterEmail)}`, max: 5, ttl: HOUR },
						{ key: exactKey, max: 1, ttl: 24 * HOUR, duplicate: true },
					],
					now,
				)
				if (guard === "limited") return { kind: "limited" }
				if (guard === "duplicate") return { kind: "duplicate" }

				const [inserted] = await tx.insert(matchPlaySignup).values({
					year: data.year,
					clubId: data.clubId,
					submitterName: data.submitterName,
					submitterEmail: data.submitterEmail,
					submitterPhone: data.submitterPhone,
					notes: data.notes || null,
					submittedAt: now,
					ipHash: contactKey(ip),
				})
				const signupId = inserted.insertId
				await tx.insert(matchPlaySignupEntry).values(
					data.entries.map((_, i) => {
						const option = requested[i]!
						const captain = captains[i]!
						return {
							signupId,
							division: option.division,
							flight: option.flight,
							isSenior: option.isSenior,
							captainName: captain.name,
							captainEmail: captain.email,
							captainPhone: captain.phone,
							captainContactId: captain.contactId,
							possibleDuplicateOfId: matches[i]?.id ?? null,
						}
					}),
				)
				return {
					kind: "stored",
					signupId,
					clubName: clubRow.name,
					entries: data.entries.map((_, i) => ({
						division: requested[i]!.division,
						flight: requested[i]!.flight,
						captainName: captains[i]!.name,
						possibleDuplicate: !!matches[i],
					})),
				}
			},
			{ isolationLevel: "read committed" },
		),
	)
}
