import { describe, expect, it } from "vitest"

import { describeMatches, matchExistingEntries } from "../duplicates"
import { signupSchema } from "../schema"

const existing = [
	{ id: 1, division: "12-Man", flight: "A", submittedAt: new Date("2027-01-05T15:00:00Z") },
	{ id: 2, division: "12-Man", flight: "A", submittedAt: new Date("2027-01-03T15:00:00Z") },
	{ id: 3, division: "Senior 4-Man", flight: "B", submittedAt: new Date("2027-01-04T03:00:00Z") },
]

describe("matchExistingEntries", () => {
	it("matches the earliest entry for the same division and flight, ignoring case", () => {
		const matches = matchExistingEntries(
			[
				{ division: "12-man", flight: "a" },
				{ division: "16-Man", flight: "A" },
			],
			existing,
		)
		expect(matches.map((m) => m?.id ?? null)).toEqual([2, null])
	})

	it("doesn't treat two teams in one submission as duplicates of each other", () => {
		const matches = matchExistingEntries(
			[
				{ division: "16-Man", flight: "B" },
				{ division: "16-Man", flight: "B" },
			],
			[],
		)
		expect(matches).toEqual([null, null])
	})
})

describe("describeMatches", () => {
	it("reports each earlier entry once, with only division, flight and Chicago date", () => {
		const matches = matchExistingEntries(
			[
				{ division: "12-Man", flight: "A" },
				{ division: "12-Man", flight: "A" },
				{ division: "Senior 4-Man", flight: "B" },
			],
			existing,
		)
		expect(describeMatches(matches)).toEqual([
			{ division: "12-Man", flight: "A", submittedOn: "2027-01-03" },
			// 03:00 UTC on Jan 4 is the evening of Jan 3 in Chicago.
			{ division: "Senior 4-Man", flight: "B", submittedOn: "2027-01-03" },
		])
	})
})

describe("signupSchema", () => {
	const valid = {
		year: 2027,
		clubId: 4,
		submitterName: " Pat Lee ",
		submitterEmail: "PAT@Example.com",
		submitterPhone: "(651) 555-0100",
		entries: [
			{
				optionId: 1,
				captainName: "Sam",
				captainEmail: "sam@example.com",
				captainPhone: "6515550101",
			},
		],
		turnstileToken: "token",
	}

	it("normalises a valid submission", () => {
		const parsed = signupSchema.parse(valid)
		expect(parsed.submitterName).toBe("Pat Lee")
		expect(parsed.submitterEmail).toBe("pat@example.com")
		expect(parsed.confirmDuplicates).toBe(false)
		expect(parsed.website).toBe("")
	})

	it("accepts a captain picked from the club's list without typed details", () => {
		const parsed = signupSchema.parse({
			...valid,
			entries: [{ optionId: 1, captainContactId: 42 }],
		})
		expect(parsed.entries[0]).toMatchObject({ captainContactId: 42, captainName: "" })
	})

	it("needs name, email and phone for a captain who isn't listed", () => {
		const result = signupSchema.safeParse({
			...valid,
			entries: [
				{ optionId: 1, captainName: "Sam", captainEmail: "not-an-email", captainPhone: "12" },
			],
		})
		expect(result.success).toBe(false)
		if (!result.success) {
			expect(result.error.issues.map((i) => i.path.at(-1)).sort()).toEqual([
				"captainEmail",
				"captainPhone",
			])
		}
	})

	it("needs at least one team and a real phone number", () => {
		expect(signupSchema.safeParse({ ...valid, entries: [] }).success).toBe(false)
		expect(signupSchema.safeParse({ ...valid, submitterPhone: "555" }).success).toBe(false)
	})
})
