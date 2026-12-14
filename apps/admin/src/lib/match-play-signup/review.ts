import {
	club,
	contact,
	type Database,
	matchPlaySignup,
	matchPlayGroup,
	matchPlaySignupEntry,
	type MatchPlaySignupStatus,
	team,
	teamCaptain,
} from "@mpga/database"
import { and, asc, eq, inArray, or, sql } from "drizzle-orm"

import { normalizeEmail, phoneDigits, sharesNamePart, splitFullName } from "../contact-matching"

type Result<T = void> = { ok: true; data: T } | { ok: false; error: string }

export interface SignupEntryRow {
	id: number
	signupId: number
	clubId: number
	clubName: string
	division: string
	flight: string
	isSenior: boolean
	captainName: string
	captainEmail: string
	captainPhone: string
	status: MatchPlaySignupStatus
	possibleDuplicateOfId: number | null
	captainContactId: number | null
	captainContactName: string | null
	teamId: number | null
	groupName: string | null
	submitterName: string
	submitterEmail: string
	submitterPhone: string
	notes: string | null
	submittedAt: Date
	reviewedAt: Date | null
}

export async function listSignupEntries(db: Database, year: number): Promise<SignupEntryRow[]> {
	const rows = await db
		.select({
			id: matchPlaySignupEntry.id,
			signupId: matchPlaySignupEntry.signupId,
			clubId: matchPlaySignup.clubId,
			clubName: club.name,
			division: matchPlaySignupEntry.division,
			flight: matchPlaySignupEntry.flight,
			isSenior: matchPlaySignupEntry.isSenior,
			captainName: matchPlaySignupEntry.captainName,
			captainEmail: matchPlaySignupEntry.captainEmail,
			captainPhone: matchPlaySignupEntry.captainPhone,
			status: matchPlaySignupEntry.status,
			possibleDuplicateOfId: matchPlaySignupEntry.possibleDuplicateOfId,
			captainContactId: matchPlaySignupEntry.captainContactId,
			captainFirst: contact.firstName,
			captainLast: contact.lastName,
			teamId: matchPlaySignupEntry.teamId,
			groupName: team.groupName,
			submitterName: matchPlaySignup.submitterName,
			submitterEmail: matchPlaySignup.submitterEmail,
			submitterPhone: matchPlaySignup.submitterPhone,
			notes: matchPlaySignup.notes,
			submittedAt: matchPlaySignup.submittedAt,
			reviewedAt: matchPlaySignupEntry.reviewedAt,
		})
		.from(matchPlaySignupEntry)
		.innerJoin(matchPlaySignup, eq(matchPlaySignup.id, matchPlaySignupEntry.signupId))
		.innerJoin(club, eq(club.id, matchPlaySignup.clubId))
		.leftJoin(contact, eq(contact.id, matchPlaySignupEntry.captainContactId))
		.leftJoin(team, eq(team.id, matchPlaySignupEntry.teamId))
		.where(eq(matchPlaySignup.year, year))
		.orderBy(asc(club.name), asc(matchPlaySignupEntry.division), asc(matchPlaySignupEntry.flight))
	return rows.map(({ captainFirst, captainLast, ...r }) => ({
		...r,
		captainContactName: captainFirst ? `${captainFirst} ${captainLast ?? ""}`.trim() : null,
		// A deleted team leaves a stale id behind; treat it as not placed.
		teamId: r.groupName ? r.teamId : null,
	}))
}

export interface CaptainSuggestion {
	contactId: number
	name: string
	email: string | null
	phone: string | null
	reason: string
	strong: boolean
}

/** Existing contacts that look like this entry's captain, best matches first. */
export async function suggestCaptainContacts(
	db: Database,
	entryId: number,
): Promise<CaptainSuggestion[]> {
	const [entry] = await db
		.select()
		.from(matchPlaySignupEntry)
		.where(eq(matchPlaySignupEntry.id, entryId))
	if (!entry) return []
	const email = normalizeEmail(entry.captainEmail)
	const phone = phoneDigits(entry.captainPhone)
	const name = splitFullName(entry.captainName)
	const conditions = [sql`lower(trim(${contact.email})) = ${email}`]
	if (name.lastName) conditions.push(eq(contact.lastName, name.lastName))
	if (name.firstName) conditions.push(eq(contact.firstName, name.firstName))
	const candidates = await db
		.select()
		.from(contact)
		.where(or(...conditions))
		.limit(200)

	const suggestions: CaptainSuggestion[] = []
	// The submitter picked this contact from the club's list.
	if (entry.captainContactId) {
		const [picked] = await db.select().from(contact).where(eq(contact.id, entry.captainContactId))
		if (picked) {
			suggestions.push({
				contactId: picked.id,
				name: `${picked.firstName} ${picked.lastName}`.trim(),
				email: picked.email,
				phone: picked.primaryPhone,
				reason: "Picked on the form",
				strong: true,
			})
		}
	}
	for (const c of candidates) {
		if (c.id === entry.captainContactId) continue
		const sameEmail = email !== "" && normalizeEmail(c.email) === email
		const samePhone =
			phone.length >= 7 && [c.primaryPhone, c.alternatePhone].some((p) => phoneDigits(p) === phone)
		const sameName =
			`${c.firstName} ${c.lastName}`.trim().toLowerCase() === entry.captainName.trim().toLowerCase()
		const overlap = sharesNamePart(c, name)
		const reason = sameEmail
			? "Same email"
			: samePhone && overlap
				? "Same phone and name"
				: sameName
					? "Same name"
					: null
		if (!reason) continue
		suggestions.push({
			contactId: c.id,
			name: `${c.firstName} ${c.lastName}`.trim(),
			email: c.email,
			phone: c.primaryPhone,
			reason,
			strong: sameEmail || (samePhone && overlap),
		})
	}
	// Keep the form's pick first; rank the rest strong matches first, then by name.
	const pinned = entry.captainContactId
		? suggestions.splice(0, suggestions[0]?.reason === "Picked on the form" ? 1 : 0)
		: []
	suggestions.sort((a, b) => Number(b.strong) - Number(a.strong) || a.name.localeCompare(b.name))
	return [...pinned, ...suggestions]
}

export type CaptainChoice =
	| { contactId: number }
	| { create: { firstName: string; lastName: string } }

/** Accept an entry, linking (or creating) the contact who will be its captain. */
export async function acceptEntry(
	db: Database,
	reviewer: { id: string; email: string },
	entryId: number,
	captain: CaptainChoice,
	now = new Date(),
): Promise<Result<{ captainContactId: number }>> {
	return db.transaction(async (tx) => {
		const [row] = await tx
			.select({ entry: matchPlaySignupEntry, year: matchPlaySignup.year })
			.from(matchPlaySignupEntry)
			.innerJoin(matchPlaySignup, eq(matchPlaySignup.id, matchPlaySignupEntry.signupId))
			.where(eq(matchPlaySignupEntry.id, entryId))
			.for("update")
		if (!row) return { ok: false, error: "That sign-up entry no longer exists." }
		const { entry, year } = row
		if (entry.teamId) return { ok: false, error: "This entry is already placed in a group." }

		let captainContactId: number
		if ("contactId" in captain) {
			const [found] = await tx
				.select({ id: contact.id })
				.from(contact)
				.where(eq(contact.id, captain.contactId))
			if (!found) return { ok: false, error: "That contact no longer exists." }
			captainContactId = found.id
		} else {
			const firstName = captain.create.firstName.trim()
			const lastName = captain.create.lastName.trim()
			if (!firstName || !lastName)
				return { ok: false, error: "Enter the captain's first and last name." }
			if (firstName.length > 30 || lastName.length > 30)
				return { ok: false, error: "Names can be up to 30 characters." }
			const [inserted] = await tx.insert(contact).values({
				firstName,
				lastName,
				email: entry.captainEmail,
				primaryPhone: entry.captainPhone,
				sendEmail: true,
				notes: `Added from a ${year} match play sign-up.`,
				updateDate: now.toISOString().replace("T", " ").replace("Z", ""),
				updateBy: reviewer.email,
			})
			captainContactId = inserted.insertId
		}

		await tx
			.update(matchPlaySignupEntry)
			.set({ status: "accepted", captainContactId, reviewedBy: reviewer.id, reviewedAt: now })
			.where(eq(matchPlaySignupEntry.id, entryId))
		return { ok: true, data: { captainContactId } }
	})
}

/** Decline an entry, or move it back to pending. Placed entries must be removed from Team Setup first. */
export async function setEntryStatus(
	db: Database,
	reviewerId: string,
	entryId: number,
	status: "declined" | "pending",
	now = new Date(),
): Promise<Result> {
	const [entry] = await db
		.select({ teamId: matchPlaySignupEntry.teamId, groupName: team.groupName })
		.from(matchPlaySignupEntry)
		.leftJoin(team, eq(team.id, matchPlaySignupEntry.teamId))
		.where(eq(matchPlaySignupEntry.id, entryId))
	if (!entry) return { ok: false, error: "That sign-up entry no longer exists." }
	if (entry.groupName)
		return {
			ok: false,
			error: `This entry is a team in ${entry.groupName}. Remove it on Team Setup first.`,
		}
	await db
		.update(matchPlaySignupEntry)
		.set({ status, teamId: null, reviewedBy: reviewerId, reviewedAt: now })
		.where(eq(matchPlaySignupEntry.id, entryId))
	return { ok: true, data: undefined }
}

export interface UnplacedEntry {
	id: number
	clubId: number
	clubName: string
	division: string
	flight: string
	isSenior: boolean
	captainContactId: number | null
	captainContactName: string | null
}

/** Accepted entries that aren't a team yet, for the Team Setup page. */
export async function listUnplacedEntries(db: Database, year: number): Promise<UnplacedEntry[]> {
	const rows = await listSignupEntries(db, year)
	return rows
		.filter((r) => r.status === "accepted" && !r.teamId)
		.map((r) => ({
			id: r.id,
			clubId: r.clubId,
			clubName: r.clubName,
			division: r.division,
			flight: r.flight,
			isSenior: r.isSenior,
			captainContactId: r.captainContactId,
			captainContactName: r.captainContactName,
		}))
}

/** Clear the placement of entries whose teams were deleted (called when Team Setup removes teams). */
export async function releaseEntriesForTeams(
	db: Database | Parameters<Parameters<Database["transaction"]>[0]>[0],
	teamIds: number[],
) {
	if (teamIds.length === 0) return
	await db
		.update(matchPlaySignupEntry)
		.set({ teamId: null })
		.where(and(inArray(matchPlaySignupEntry.teamId, teamIds)))
}

/**
 * Make an accepted entry a team in one of the season's groups, with its captain. This is the
 * only step that creates a team from a sign-up.
 */
export async function placeEntry(
	db: Database,
	entryId: number,
	groupId: number,
): Promise<Result<{ teamId: number; groupName: string }>> {
	return db.transaction(async (tx) => {
		const [entry] = await tx
			.select({
				id: matchPlaySignupEntry.id,
				status: matchPlaySignupEntry.status,
				teamId: matchPlaySignupEntry.teamId,
				isSenior: matchPlaySignupEntry.isSenior,
				captainContactId: matchPlaySignupEntry.captainContactId,
				clubId: matchPlaySignup.clubId,
				year: matchPlaySignup.year,
			})
			.from(matchPlaySignupEntry)
			.innerJoin(matchPlaySignup, eq(matchPlaySignup.id, matchPlaySignupEntry.signupId))
			.where(eq(matchPlaySignupEntry.id, entryId))
			.for("update")
		if (!entry) return { ok: false, error: "That sign-up entry no longer exists." }
		if (entry.status !== "accepted")
			return { ok: false, error: "Accept the entry before placing it." }
		if (entry.teamId) {
			const [existing] = await tx
				.select({ id: team.id })
				.from(team)
				.where(eq(team.id, entry.teamId))
			if (existing) return { ok: false, error: "This entry is already a team." }
		}

		const [group] = await tx
			.select({ groupName: matchPlayGroup.groupName, year: matchPlayGroup.year })
			.from(matchPlayGroup)
			.where(eq(matchPlayGroup.id, groupId))
		if (!group || group.year !== entry.year)
			return { ok: false, error: `Choose one of the ${entry.year} groups.` }

		// Team Setup keeps one team per club in a group.
		const [clash] = await tx
			.select({ id: team.id })
			.from(team)
			.where(
				and(
					eq(team.year, entry.year),
					eq(team.groupName, group.groupName),
					eq(team.clubId, entry.clubId),
				),
			)
		if (clash) return { ok: false, error: `That club already has a team in ${group.groupName}.` }

		const [inserted] = await tx.insert(team).values({
			year: entry.year,
			groupName: group.groupName,
			isSenior: entry.isSenior,
			clubId: entry.clubId,
		})
		const teamId = inserted.insertId
		if (entry.captainContactId) {
			await tx.insert(teamCaptain).values({ teamId, contactId: entry.captainContactId })
		}
		await tx
			.update(matchPlaySignupEntry)
			.set({ teamId })
			.where(eq(matchPlaySignupEntry.id, entryId))
		return { ok: true, data: { teamId, groupName: group.groupName } }
	})
}
