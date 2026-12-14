import { describe, expect, it, vi } from "vitest"

vi.mock("../actions", () => ({ listUnplacedEntriesAction: vi.fn(), placeEntryAction: vi.fn() }))
import { suggestGroups } from "../unplaced-entries"

// The 2026 group names.
const groups = [
	"12-Man A Central",
	"12-Man A North",
	"12-Man B South",
	"16-Man A",
	"16-Man B",
	"8-Man A Playoffs",
	"Sr. 4-Man A",
	"Sr. 4-Man B",
	"Sr. 8-Man A North",
	"Sr. 8-Man B East",
].map((groupName, id) => ({ id, groupName }))

const names = (list: { groupName: string }[]) => list.map((g) => g.groupName)

describe("suggestGroups", () => {
	it("suggests groups with the same player count and flight", () => {
		expect(names(suggestGroups(groups, { division: "12-Man", flight: "A" }).suggested)).toEqual([
			"12-Man A Central",
			"12-Man A North",
		])
	})

	it("matches senior divisions to the Sr. groups", () => {
		expect(
			names(suggestGroups(groups, { division: "Senior 8-Man", flight: "A" }).suggested),
		).toEqual(["8-Man A Playoffs", "Sr. 8-Man A North"])
	})

	it("keeps every other group available", () => {
		const { suggested, others } = suggestGroups(groups, { division: "16-Man", flight: "C" })
		expect(suggested).toEqual([])
		expect(others).toHaveLength(groups.length)
	})
})
