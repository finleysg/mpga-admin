import {
	boolean,
	date,
	datetime,
	index,
	int,
	mysqlTable,
	primaryKey,
	unique,
	varchar,
} from "drizzle-orm/mysql-core"

import { club } from "./schema"

// Self-hosted match play sign-up. A signup is one submission from the public form; each entry is
// one team the club asks for. Entries never create teams by themselves: the committee accepts
// them and then places them into a group on Team Setup, which creates the team.
//
// User ids (better-auth `user.id`) are stored without foreign keys, as in the library schema.

/** The sign-up window for a season, as Chicago calendar dates (YYYY-MM-DD). */
export const matchPlaySignupSeason = mysqlTable("matchPlaySignupSeason", {
	year: int().primaryKey(),
	opensOn: date({ mode: "string" }).notNull(),
	closesOn: date({ mode: "string" }).notNull(),
	updatedBy: varchar({ length: 36 }).notNull(),
	updatedAt: datetime({ mode: "date", fsp: 3 }).notNull(),
})

/** What a club can sign up for in a season: a division and a flight, e.g. "12-Man" / "A". */
export const matchPlaySignupOption = mysqlTable(
	"matchPlaySignupOption",
	{
		id: int().autoincrement().notNull(),
		year: int().notNull(),
		division: varchar({ length: 40 }).notNull(),
		flight: varchar({ length: 10 }).notNull(),
		isSenior: boolean().notNull(),
		sortOrder: int().notNull(),
	},
	(table) => [
		primaryKey({ columns: [table.id], name: "matchPlaySignupOption_id" }),
		unique("matchPlaySignupOption_year_division_flight").on(
			table.year,
			table.division,
			table.flight,
		),
	],
)

export const matchPlaySignup = mysqlTable(
	"matchPlaySignup",
	{
		id: int().autoincrement().notNull(),
		year: int().notNull(),
		clubId: int()
			.notNull()
			.references(() => club.id),
		submitterName: varchar({ length: 100 }).notNull(),
		submitterEmail: varchar({ length: 254 }).notNull(),
		submitterPhone: varchar({ length: 20 }).notNull(),
		notes: varchar({ length: 2000 }),
		submittedAt: datetime({ mode: "date", fsp: 3 }).notNull(),
		/** sha256 of the submitter's IP, for spotting abuse without keeping the address. */
		ipHash: varchar({ length: 64 }).notNull(),
	},
	(table) => [
		primaryKey({ columns: [table.id], name: "matchPlaySignup_id" }),
		index("matchPlaySignup_year_club").on(table.year, table.clubId),
	],
)

export type MatchPlaySignupStatus = "pending" | "accepted" | "declined"

export const matchPlaySignupEntry = mysqlTable(
	"matchPlaySignupEntry",
	{
		id: int().autoincrement().notNull(),
		signupId: int()
			.notNull()
			.references(() => matchPlaySignup.id),
		// Copied from the option, so later edits to the season's options don't rewrite history.
		division: varchar({ length: 40 }).notNull(),
		flight: varchar({ length: 10 }).notNull(),
		isSenior: boolean().notNull(),
		captainName: varchar({ length: 100 }).notNull(),
		captainEmail: varchar({ length: 254 }).notNull(),
		captainPhone: varchar({ length: 20 }).notNull(),
		status: varchar({ length: 10 }).$type<MatchPlaySignupStatus>().notNull().default("pending"),
		/** An earlier entry for the same club, division and flight that the submitter confirmed past. */
		possibleDuplicateOfId: int(),
		/** The contact chosen (or created) for the captain when the entry was accepted. */
		captainContactId: int(),
		/** The team created when the entry was placed into a group. No FK: deleting a team frees it. */
		teamId: int(),
		reviewedBy: varchar({ length: 36 }),
		reviewedAt: datetime({ mode: "date", fsp: 3 }),
	},
	(table) => [
		primaryKey({ columns: [table.id], name: "matchPlaySignupEntry_id" }),
		index("matchPlaySignupEntry_signup").on(table.signupId),
		index("matchPlaySignupEntry_team").on(table.teamId),
	],
)
