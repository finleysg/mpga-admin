import { chicagoToday, type SignupDuplicateMatch } from "@mpga/types"

export interface ExistingEntry {
	id: number
	division: string
	flight: string
	submittedAt: Date
}

export interface RequestedEntry {
	division: string
	flight: string
}

const keyOf = (e: RequestedEntry) => `${e.division.toLowerCase()}|${e.flight.toLowerCase()}`

/**
 * For each requested entry, the earliest live entry the club already has for the same division
 * and flight this season, or null. Requests repeated within one submission don't match each
 * other: a club may enter two teams in the same flight.
 */
export function matchExistingEntries(
	requested: readonly RequestedEntry[],
	existing: readonly ExistingEntry[],
): (ExistingEntry | null)[] {
	const earliest = new Map<string, ExistingEntry>()
	for (const e of existing) {
		const key = keyOf(e)
		const seen = earliest.get(key)
		if (!seen || e.submittedAt < seen.submittedAt) earliest.set(key, e)
	}
	return requested.map((r) => earliest.get(keyOf(r)) ?? null)
}

/** What the public form may be told: division, flight and date only, never who submitted it. */
export function describeMatches(
	matches: readonly (ExistingEntry | null)[],
): SignupDuplicateMatch[] {
	const seen = new Set<number>()
	const result: SignupDuplicateMatch[] = []
	for (const m of matches) {
		if (!m || seen.has(m.id)) continue
		seen.add(m.id)
		result.push({
			division: m.division,
			flight: m.flight,
			submittedOn: chicagoToday(m.submittedAt),
		})
	}
	return result
}
