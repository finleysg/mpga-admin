import { describe, expect, it } from "vitest"

import { chicagoToday, formatSignupDate, isIsoDate, signupWindowStatus } from "../match-play-signup"

const window = { year: 2027, opensOn: "2027-01-01", closesOn: "2027-03-31" }

describe("signupWindowStatus", () => {
	it("opens at midnight Central, not midnight UTC", () => {
		// 11:30 pm Central on Dec 31 is already Jan 1 in UTC.
		expect(signupWindowStatus(window, new Date("2027-01-01T05:30:00Z"))).toBe("upcoming")
		// 12:05 am Central on Jan 1.
		expect(signupWindowStatus(window, new Date("2027-01-01T06:05:00Z"))).toBe("open")
	})

	it("stays open through the last day and closes after midnight Central", () => {
		// 11:59 pm Central (CDT, UTC-5) on Mar 31.
		expect(signupWindowStatus(window, new Date("2027-04-01T04:59:00Z"))).toBe("open")
		expect(signupWindowStatus(window, new Date("2027-04-01T05:01:00Z"))).toBe("closed")
	})
})

describe("dates", () => {
	it("reads today in Chicago", () => {
		expect(chicagoToday(new Date("2026-12-14T03:00:00Z"))).toBe("2026-12-13")
	})

	it("formats a stored date without shifting the day", () => {
		expect(formatSignupDate("2027-03-31")).toBe("March 31, 2027")
	})

	it("validates calendar dates", () => {
		expect(isIsoDate("2027-02-28")).toBe(true)
		expect(isIsoDate("2027-02-30")).toBe(false)
		expect(isIsoDate("2027-2-3")).toBe(false)
	})
})
