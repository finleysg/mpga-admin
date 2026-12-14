import { chicagoToday } from "@mpga/types"

/**
 * The season the sign-up admin pages open on: this year until the summer season is over, then
 * next year's, which is the one being prepared and signed up for.
 */
export function signupYearToManage(now = new Date()): number {
	const today = chicagoToday(now)
	const year = Number(today.slice(0, 4))
	return today.slice(5, 7) >= "09" ? year + 1 : year
}
