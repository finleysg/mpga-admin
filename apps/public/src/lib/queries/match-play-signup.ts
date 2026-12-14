import {
	club,
	clubContact,
	contact,
	matchPlaySignupOption,
	matchPlaySignupSeason,
} from "@mpga/database"
import {
	type SignupClub,
	type SignupOption,
	type SignupWindow,
	type SignupWindowStatus,
	signupWindowStatus,
} from "@mpga/types"
import { asc, desc, eq } from "drizzle-orm"

import { db } from "../db"

export interface SignupSeason {
	window: SignupWindow
	status: SignupWindowStatus
}

/**
 * The sign-up season the public site talks about: the one open now, else the next one to open,
 * else the most recent that closed. Null when no season has dates.
 */
export async function getSignupSeason(now = new Date()): Promise<SignupSeason | null> {
	try {
		const seasons = await db
			.select({
				year: matchPlaySignupSeason.year,
				opensOn: matchPlaySignupSeason.opensOn,
				closesOn: matchPlaySignupSeason.closesOn,
			})
			.from(matchPlaySignupSeason)
			.orderBy(desc(matchPlaySignupSeason.year))
		const withStatus = seasons.map((window) => ({
			window,
			status: signupWindowStatus(window, now),
		}))
		return (
			withStatus.find((s) => s.status === "open") ??
			withStatus.filter((s) => s.status === "upcoming").at(-1) ??
			withStatus.find((s) => s.status === "closed") ??
			null
		)
	} catch (error) {
		console.error("Failed to load match play sign-up season:", error)
		return null
	}
}

export async function getSignupOptions(year: number): Promise<SignupOption[]> {
	return db
		.select({
			id: matchPlaySignupOption.id,
			division: matchPlaySignupOption.division,
			flight: matchPlaySignupOption.flight,
			isSenior: matchPlaySignupOption.isSenior,
		})
		.from(matchPlaySignupOption)
		.where(eq(matchPlaySignupOption.year, year))
		.orderBy(asc(matchPlaySignupOption.sortOrder), asc(matchPlaySignupOption.id))
}

/**
 * Active clubs with their contacts' names, for the club and captain pickers. The public club page
 * already lists these names; emails and phones never leave the server.
 */
export async function getSignupClubs(): Promise<SignupClub[]> {
	const [clubs, members] = await Promise.all([
		db
			.select({ id: club.id, name: club.name })
			.from(club)
			.where(eq(club.archived, false))
			.orderBy(asc(club.name)),
		db
			.select({
				clubId: clubContact.clubId,
				id: contact.id,
				firstName: contact.firstName,
				lastName: contact.lastName,
			})
			.from(clubContact)
			.innerJoin(contact, eq(contact.id, clubContact.contactId))
			.orderBy(asc(contact.lastName), asc(contact.firstName)),
	])
	const byClub = new Map<number, SignupClub["members"]>()
	for (const m of members) {
		const list = byClub.get(m.clubId) ?? []
		// A contact linked to the same club twice shows once.
		if (!list.some((x) => x.id === m.id))
			list.push({ id: m.id, name: `${m.firstName} ${m.lastName}`.trim() })
		byClub.set(m.clubId, list)
	}
	return clubs.map((c) => ({ ...c, members: byClub.get(c.id) ?? [] }))
}
