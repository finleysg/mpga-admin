// Shared by the public sign-up page and the admin site, so both agree on when sign-up is open.
// MPGA is in Minnesota: windows are Chicago calendar days, so sign-up opens at midnight Central
// whatever time zone the server runs in.

export const SIGNUP_TIME_ZONE = "America/Chicago"

/** Today's date in Chicago as YYYY-MM-DD. */
export function chicagoToday(now = new Date()): string {
	return new Intl.DateTimeFormat("en-CA", {
		timeZone: SIGNUP_TIME_ZONE,
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	}).format(now)
}

export interface SignupWindow {
	year: number
	/** First day sign-up is open (YYYY-MM-DD, Chicago). */
	opensOn: string
	/** Last day sign-up is open, through 11:59 pm Chicago (YYYY-MM-DD). */
	closesOn: string
}

export type SignupWindowStatus = "upcoming" | "open" | "closed"

export function signupWindowStatus(window: SignupWindow, now = new Date()): SignupWindowStatus {
	const today = chicagoToday(now)
	if (today < window.opensOn) return "upcoming"
	if (today > window.closesOn) return "closed"
	return "open"
}

/** "2027-03-31" -> "March 31, 2027", without time-zone shifts. */
export function formatSignupDate(value: string): string {
	const [y, m, d] = value.split("-").map(Number)
	return new Date(Date.UTC(y!, m! - 1, d!)).toLocaleDateString("en-US", {
		timeZone: "UTC",
		month: "long",
		day: "numeric",
		year: "numeric",
	})
}

export function isIsoDate(value: string): boolean {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
	const [y, m, d] = value.split("-").map(Number)
	const date = new Date(Date.UTC(y!, m! - 1, d!))
	return date.getUTCFullYear() === y && date.getUTCMonth() === m! - 1 && date.getUTCDate() === d
}

/** One option a club can sign up for, as the public form shows it. */
export interface SignupOption {
	id: number
	division: string
	flight: string
	isSenior: boolean
}

export function optionLabel(option: Pick<SignupOption, "division" | "flight">): string {
	return `${option.division} ${option.flight}`
}

/** The entries the form asks about when the club already has one for the same division/flight. */
export interface SignupDuplicateMatch {
	division: string
	flight: string
	/** YYYY-MM-DD (Chicago) the earlier entry was submitted. */
	submittedOn: string
}

/** A club's contact, offered as a captain on the public form. Names only, never contact details. */
export interface SignupClubMember {
	id: number
	name: string
}

export interface SignupClub {
	id: number
	name: string
	members: SignupClubMember[]
}
