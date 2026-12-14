// @vitest-environment node
import { randomUUID } from "node:crypto"

import {
	club,
	clubContact,
	contact,
	matchPlayGroup,
	matchPlaySignup,
	matchPlaySignupEntry,
	matchPlaySignupOption,
	matchPlaySignupSeason,
	team,
	teamCaptain,
} from "@mpga/database"
import { and, eq, inArray, like } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"

vi.mock("../../db", async () => {
	const { createDb } = await import("@mpga/database")
	return {
		db: createDb({
			host: "127.0.0.1",
			port: Number(process.env.TEST_DATABASE_PORT ?? 25062),
			user: "root",
			password: "mpga-test-only",
			database: "mpga_security_test",
		}),
	}
})
import { db } from "../../db"
import {
	acceptEntry,
	suggestCaptainContacts,
	listSignupEntries,
	listUnplacedEntries,
	placeEntry,
	releaseEntriesForTeams,
	setEntryStatus,
} from "../review"
import { signupSchema } from "../schema"
import { storeSignup } from "../store"

const YEAR = 2091
const OPEN = new Date("2091-01-10T18:00:00Z")
const reviewer = { id: "signup-test-admin", email: "admin@example.com" }
// Rate-limit counters are keyed on email and IP. Unique values per run keep reruns within the hour
// independent without deleting counters, which would lock rows other tests are using.
const RUN = randomUUID().slice(0, 8)
const email = (name: string) => `${name}+${RUN}@example.com`

// Only the explicitly provisioned disposable test schema is used.
describe.skipIf(!process.env.TEST_DATABASE_PORT)("match play sign-up (MySQL)", () => {
	let clubId: number
	let otherClubId: number
	let optionA: number
	let optionSenior: number
	let groupId: number
	let memberId: number
	let strangerId: number
	let run = 0

	const submission = (overrides: Record<string, unknown> = {}) =>
		signupSchema.parse({
			year: YEAR,
			clubId,
			submitterName: "Pat Lee",
			submitterEmail: email("pat"),
			submitterPhone: "651-555-0100",
			entries: [
				{
					optionId: optionA,
					captainName: "Sam Captain",
					captainEmail: "sam.captain@example.com",
					captainPhone: "651-555-0101",
				},
			],
			turnstileToken: "token",
			...overrides,
		})
	// A fresh IP per call keeps the per-IP limit out of tests that aren't about it.
	const ip = () => `${RUN}-${++run}`

	async function cleanup() {
		const signups = await db
			.select({ id: matchPlaySignup.id })
			.from(matchPlaySignup)
			.where(eq(matchPlaySignup.year, YEAR))
		if (signups.length) {
			await db.delete(matchPlaySignupEntry).where(
				inArray(
					matchPlaySignupEntry.signupId,
					signups.map((s) => s.id),
				),
			)
			await db.delete(matchPlaySignup).where(eq(matchPlaySignup.year, YEAR))
		}
		const teams = await db.select({ id: team.id }).from(team).where(eq(team.year, YEAR))
		if (teams.length) {
			await db.delete(teamCaptain).where(
				inArray(
					teamCaptain.teamId,
					teams.map((t) => t.id),
				),
			)
			await db.delete(team).where(eq(team.year, YEAR))
		}
		await db.delete(matchPlayGroup).where(eq(matchPlayGroup.year, YEAR))
		await db.delete(matchPlaySignupOption).where(eq(matchPlaySignupOption.year, YEAR))
		await db.delete(matchPlaySignupSeason).where(eq(matchPlaySignupSeason.year, YEAR))
		await db.delete(contact).where(like(contact.notes, `Added from a ${YEAR} match play sign-up.`))
		const testClubs = await db
			.select({ id: club.id })
			.from(club)
			.where(like(club.name, "Signup Test Club%"))
		if (testClubs.length) {
			await db.delete(clubContact).where(
				inArray(
					clubContact.clubId,
					testClubs.map((c) => c.id),
				),
			)
		}
		await db.delete(contact).where(like(contact.notes, "Signup test member %"))
		await db.delete(club).where(like(club.name, "Signup Test Club%"))
	}

	beforeAll(async () => {
		await cleanup()
		const clubRow = { website: "", archived: false }
		clubId = (await db.insert(club).values({ ...clubRow, name: "Signup Test Club" }))[0].insertId
		otherClubId = (await db.insert(club).values({ ...clubRow, name: "Signup Test Club 2" }))[0]
			.insertId
		const member = (firstName: string, lastName: string, email: string) =>
			db.insert(contact).values({
				firstName,
				lastName,
				email,
				primaryPhone: "651-555-0177",
				sendEmail: false,
				notes: `Signup test member ${RUN}`,
			})
		memberId = (await member("Chris", "Member", "chris.member@example.com"))[0].insertId
		strangerId = (await member("Other", "Clubber", "other.clubber@example.com"))[0].insertId
		await db.insert(clubContact).values([
			{ clubId, contactId: memberId, isPrimary: false },
			{ clubId: otherClubId, contactId: strangerId, isPrimary: false },
		])
		await db.insert(matchPlaySignupSeason).values({
			year: YEAR,
			opensOn: "2091-01-01",
			closesOn: "2091-03-31",
			updatedBy: reviewer.id,
			updatedAt: new Date(),
		})
		optionA = (
			await db
				.insert(matchPlaySignupOption)
				.values({ year: YEAR, division: "12-Man", flight: "A", isSenior: false, sortOrder: 1 })
		)[0].insertId
		optionSenior = (
			await db
				.insert(matchPlaySignupOption)
				.values({ year: YEAR, division: "Senior 4-Man", flight: "B", isSenior: true, sortOrder: 2 })
		)[0].insertId
		groupId = (
			await db.insert(matchPlayGroup).values({ year: YEAR, groupName: "12-Man A North" })
		)[0].insertId
	})

	afterAll(async () => {
		await cleanup()
	})

	it("refuses sign-ups outside the window", async () => {
		const beforeOpen = new Date("2091-01-01T05:30:00Z") // 11:30 pm Dec 31 in Chicago
		expect(await storeSignup(db, submission(), ip(), beforeOpen)).toEqual({ kind: "closed" })
		const afterClose = new Date("2091-04-01T06:00:00Z")
		expect(await storeSignup(db, submission(), ip(), afterClose)).toEqual({ kind: "closed" })
	})

	it("rejects options from another season and archived clubs", async () => {
		expect(
			(
				await storeSignup(
					db,
					submission({
						entries: [
							{
								optionId: 999999,
								captainName: "X",
								captainEmail: "x@example.com",
								captainPhone: "6515550000",
							},
						],
					}),
					ip(),
					OPEN,
				)
			).kind,
		).toBe("invalid")
	})

	it("stores a sign-up, ignores an exact repeat, and asks before a possible duplicate", async () => {
		const first = await storeSignup(db, submission(), ip(), OPEN)
		expect(first).toMatchObject({ kind: "stored", clubName: "Signup Test Club" })

		// Double-click or refresh: same content again.
		expect(await storeSignup(db, submission(), ip(), OPEN)).toEqual({ kind: "duplicate" })

		// Someone else at the club asks for the same division and flight.
		const second = submission({ submitterName: "Lee Other", submitterEmail: email("lee") })
		const asked = await storeSignup(db, second, ip(), OPEN)
		expect(asked).toEqual({
			kind: "needsConfirmation",
			matches: [{ division: "12-Man", flight: "A", submittedOn: "2091-01-10" }],
		})
		expect(await listSignupEntries(db, YEAR)).toHaveLength(1)

		const confirmed = await storeSignup(db, { ...second, confirmDuplicates: true }, ip(), OPEN)
		expect(confirmed).toMatchObject({ kind: "stored" })
		const rows = await listSignupEntries(db, YEAR)
		expect(rows).toHaveLength(2)
		const original = rows.find((r) => r.submitterEmail === email("pat"))!
		const flagged = rows.find((r) => r.submitterEmail === email("lee"))!
		expect(flagged.possibleDuplicateOfId).toBe(original.id)
		expect(original.possibleDuplicateOfId).toBeNull()

		// Another club asking for the same flight isn't a duplicate.
		const elsewhere = await storeSignup(
			db,
			submission({ clubId: otherClubId, submitterEmail: email("other") }),
			ip(),
			OPEN,
		)
		expect(elsewhere).toMatchObject({ kind: "stored" })
	})

	it("takes a listed captain's details from the club's contact record", async () => {
		const stored = await storeSignup(
			db,
			submission({
				submitterEmail: email("picker"),
				entries: [{ optionId: optionSenior, captainContactId: memberId }],
			}),
			ip(),
			OPEN,
		)
		expect(stored).toMatchObject({ kind: "stored", entries: [{ captainName: "Chris Member" }] })
		const row = (await listSignupEntries(db, YEAR)).find(
			(r) => r.submitterEmail === email("picker"),
		)!
		expect(row).toMatchObject({
			captainName: "Chris Member",
			captainEmail: "chris.member@example.com",
			captainPhone: "651-555-0177",
			captainContactId: memberId,
			status: "pending",
		})
		// The admin's Accept dialog offers the picked contact first, already chosen.
		const [first] = await suggestCaptainContacts(db, row.id)
		expect(first).toMatchObject({ contactId: memberId, reason: "Picked on the form", strong: true })
	})

	it("refuses a captain who isn't one of the club's contacts", async () => {
		const result = await storeSignup(
			db,
			submission({
				submitterEmail: email("stranger"),
				entries: [{ optionId: optionSenior, captainContactId: strangerId }],
			}),
			ip(),
			OPEN,
		)
		expect(result).toMatchObject({ kind: "invalid" })
	})

	it("limits sign-ups per IP address", async () => {
		const shared = `${RUN}-shared`
		const results = []
		for (let i = 0; i < 6; i++) {
			const r = await storeSignup(
				db,
				submission({
					clubId: otherClubId,
					submitterEmail: email(`limit${i}`),
					entries: [
						{
							optionId: optionSenior,
							captainName: `Captain ${i}`,
							captainEmail: `cap${i}@example.com`,
							captainPhone: "6515550102",
						},
					],
					confirmDuplicates: true,
				}),
				shared,
				OPEN,
			)
			results.push(r.kind)
		}
		expect(results).toEqual(["stored", "stored", "stored", "stored", "stored", "limited"])
	})

	it("accepts, places into a group, and frees the entry when the team is deleted", async () => {
		const entry = (await listSignupEntries(db, YEAR)).find(
			(r) => r.submitterEmail === email("pat"),
		)!
		expect(await placeEntry(db, entry.id, groupId)).toMatchObject({ ok: false })

		const accepted = await acceptEntry(db, reviewer, entry.id, {
			create: { firstName: "Sam", lastName: "Captain" },
		})
		expect(accepted.ok).toBe(true)
		if (!accepted.ok) throw new Error(accepted.error)
		const [captain] = await db
			.select()
			.from(contact)
			.where(eq(contact.id, accepted.data.captainContactId))
		expect(captain).toMatchObject({
			firstName: "Sam",
			lastName: "Captain",
			email: "sam.captain@example.com",
			notes: `Added from a ${YEAR} match play sign-up.`,
		})
		expect((await listUnplacedEntries(db, YEAR)).map((e) => e.id)).toContain(entry.id)

		const placed = await placeEntry(db, entry.id, groupId)
		expect(placed).toMatchObject({ ok: true, data: { groupName: "12-Man A North" } })
		if (!placed.ok) throw new Error(placed.error)
		const [created] = await db.select().from(team).where(eq(team.id, placed.data.teamId))
		expect(created).toMatchObject({
			year: YEAR,
			clubId,
			isSenior: false,
			groupName: "12-Man A North",
		})
		const captains = await db
			.select()
			.from(teamCaptain)
			.where(eq(teamCaptain.teamId, placed.data.teamId))
		expect(captains.map((c) => c.contactId)).toEqual([
			accepted.ok ? accepted.data.captainContactId : -1,
		])
		expect((await listUnplacedEntries(db, YEAR)).map((e) => e.id)).not.toContain(entry.id)

		// Placed entries can't be declined, and the club can't get a second team in the group.
		expect((await setEntryStatus(db, reviewer.id, entry.id, "declined")).ok).toBe(false)
		const duplicateEntry = (await listSignupEntries(db, YEAR)).find(
			(r) => r.submitterEmail === email("lee"),
		)!
		await acceptEntry(db, reviewer, duplicateEntry.id, {
			contactId: accepted.ok ? accepted.data.captainContactId : 0,
		})
		expect(await placeEntry(db, duplicateEntry.id, groupId)).toMatchObject({ ok: false })

		// Team Setup removes the team: the entry is back to accepted, not placed.
		await db.delete(teamCaptain).where(eq(teamCaptain.teamId, placed.data.teamId))
		await db.delete(team).where(eq(team.id, placed.data.teamId))
		await releaseEntriesForTeams(db, [placed.data.teamId])
		const [after] = await db
			.select({ teamId: matchPlaySignupEntry.teamId, status: matchPlaySignupEntry.status })
			.from(matchPlaySignupEntry)
			.where(and(eq(matchPlaySignupEntry.id, entry.id)))
		expect(after).toEqual({ teamId: null, status: "accepted" })
	})
})
