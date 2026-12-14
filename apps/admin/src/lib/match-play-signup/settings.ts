import { type Database, matchPlaySignupOption, matchPlaySignupSeason } from "@mpga/database"
import { isIsoDate } from "@mpga/types"
import { and, asc, eq, max } from "drizzle-orm"

export interface SignupOptionRow {
	id: number
	division: string
	flight: string
	isSenior: boolean
	sortOrder: number
}

export interface SignupSettings {
	year: number
	window: { opensOn: string; closesOn: string } | null
	options: SignupOptionRow[]
}

type Result<T = void> = { ok: true; data: T } | { ok: false; error: string }

function isDuplicateKey(error: unknown): boolean {
	for (let e: unknown = error, depth = 0; e && depth < 5; depth++) {
		const err = e as { code?: string; errno?: number; cause?: unknown }
		if (err.code === "ER_DUP_ENTRY" || err.errno === 1062) return true
		e = err.cause
	}
	return false
}

export async function getSignupSettings(db: Database, year: number): Promise<SignupSettings> {
	const [season] = await db
		.select()
		.from(matchPlaySignupSeason)
		.where(eq(matchPlaySignupSeason.year, year))
	const options = await db
		.select({
			id: matchPlaySignupOption.id,
			division: matchPlaySignupOption.division,
			flight: matchPlaySignupOption.flight,
			isSenior: matchPlaySignupOption.isSenior,
			sortOrder: matchPlaySignupOption.sortOrder,
		})
		.from(matchPlaySignupOption)
		.where(eq(matchPlaySignupOption.year, year))
		.orderBy(asc(matchPlaySignupOption.sortOrder), asc(matchPlaySignupOption.id))
	return {
		year,
		window: season ? { opensOn: season.opensOn, closesOn: season.closesOn } : null,
		options,
	}
}

export async function saveSignupWindow(
	db: Database,
	userId: string,
	input: { year: number; opensOn: string; closesOn: string },
	now = new Date(),
): Promise<Result> {
	if (!isIsoDate(input.opensOn) || !isIsoDate(input.closesOn))
		return { ok: false, error: "Enter both dates." }
	if (input.closesOn < input.opensOn)
		return { ok: false, error: "The closing date must be on or after the opening date." }
	await db
		.insert(matchPlaySignupSeason)
		.values({ ...input, updatedBy: userId, updatedAt: now })
		.onDuplicateKeyUpdate({
			set: { opensOn: input.opensOn, closesOn: input.closesOn, updatedBy: userId, updatedAt: now },
		})
	return { ok: true, data: undefined }
}

function cleanOption(input: { division: string; flight: string }) {
	return {
		division: input.division.trim().replace(/\s+/g, " "),
		flight: input.flight.trim().toUpperCase(),
	}
}

export async function addSignupOption(
	db: Database,
	input: { year: number; division: string; flight: string; isSenior: boolean },
): Promise<Result<{ id: number }>> {
	const { division, flight } = cleanOption(input)
	if (!division || !flight) return { ok: false, error: "Enter a division and a flight." }
	if (division.length > 40 || flight.length > 10)
		return { ok: false, error: "Division or flight is too long." }
	const [last] = await db
		.select({ sortOrder: max(matchPlaySignupOption.sortOrder) })
		.from(matchPlaySignupOption)
		.where(eq(matchPlaySignupOption.year, input.year))
	try {
		const [inserted] = await db.insert(matchPlaySignupOption).values({
			year: input.year,
			division,
			flight,
			isSenior: input.isSenior,
			sortOrder: (last?.sortOrder ?? 0) + 1,
		})
		return { ok: true, data: { id: inserted.insertId } }
	} catch (error) {
		if (isDuplicateKey(error))
			return { ok: false, error: `${division} ${flight} is already an option for ${input.year}.` }
		throw error
	}
}

export async function deleteSignupOption(db: Database, id: number): Promise<Result> {
	// Entries keep their own copy of division and flight, so removing an option loses nothing.
	await db.delete(matchPlaySignupOption).where(eq(matchPlaySignupOption.id, id))
	return { ok: true, data: undefined }
}

/** Swap an option with its neighbour above (-1) or below (+1). */
export async function moveSignupOption(
	db: Database,
	id: number,
	direction: -1 | 1,
): Promise<Result> {
	const [option] = await db
		.select()
		.from(matchPlaySignupOption)
		.where(eq(matchPlaySignupOption.id, id))
	if (!option) return { ok: false, error: "That option no longer exists." }
	const siblings = await db
		.select({ id: matchPlaySignupOption.id })
		.from(matchPlaySignupOption)
		.where(eq(matchPlaySignupOption.year, option.year))
		.orderBy(asc(matchPlaySignupOption.sortOrder), asc(matchPlaySignupOption.id))
	const index = siblings.findIndex((s) => s.id === id)
	const target = index + direction
	if (target < 0 || target >= siblings.length) return { ok: true, data: undefined }
	const order = siblings.map((s) => s.id)
	;[order[index], order[target]] = [order[target]!, order[index]!]
	await db.transaction(async (tx) => {
		for (let i = 0; i < order.length; i++) {
			await tx
				.update(matchPlaySignupOption)
				.set({ sortOrder: i + 1 })
				.where(eq(matchPlaySignupOption.id, order[i]!))
		}
	})
	return { ok: true, data: undefined }
}

/** Copy another year's options, skipping any this year already has. */
export async function copySignupOptions(
	db: Database,
	fromYear: number,
	toYear: number,
): Promise<Result<{ count: number }>> {
	if (fromYear === toYear) return { ok: false, error: "Choose a different year to copy from." }
	const source = await getSignupSettings(db, fromYear)
	if (source.options.length === 0)
		return { ok: false, error: `${fromYear} has no sign-up options to copy.` }
	const existing = await getSignupSettings(db, toYear)
	const have = new Set(existing.options.map((o) => `${o.division}|${o.flight}`.toLowerCase()))
	const start = existing.options.reduce((m, o) => Math.max(m, o.sortOrder), 0)
	const toAdd = source.options.filter((o) => !have.has(`${o.division}|${o.flight}`.toLowerCase()))
	if (toAdd.length > 0) {
		await db.insert(matchPlaySignupOption).values(
			toAdd.map((o, i) => ({
				year: toYear,
				division: o.division,
				flight: o.flight,
				isSenior: o.isSenior,
				sortOrder: start + i + 1,
			})),
		)
	}
	return { ok: true, data: { count: toAdd.length } }
}

export async function setSignupOptionSenior(
	db: Database,
	id: number,
	isSenior: boolean,
): Promise<Result> {
	await db
		.update(matchPlaySignupOption)
		.set({ isSenior })
		.where(and(eq(matchPlaySignupOption.id, id)))
	return { ok: true, data: undefined }
}
