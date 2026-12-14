// @vitest-environment node
import { NextRequest } from "next/server"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const { store, notify, confirm } = vi.hoisted(() => ({
	store: vi.fn(),
	notify: vi.fn(),
	confirm: vi.fn(),
}))
vi.mock("../store", () => ({ storeSignup: store }))
vi.mock("../../db", () => ({ db: {} }))
vi.mock("../../email", () => ({
	sendSignupNotificationEmail: notify,
	sendSignupConfirmationEmail: confirm,
}))
import { POST } from "../../../app/api/match-play-signups/route"

const data = {
	year: 2027,
	clubId: 4,
	submitterName: "Pat Lee",
	submitterEmail: "pat@example.com",
	submitterPhone: "651-555-0100",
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
const stored = {
	kind: "stored",
	signupId: 1,
	clubName: "Keller",
	entries: [{ division: "12-Man", flight: "A", captainName: "Sam", possibleDuplicate: false }],
}
const fetchMock = vi.fn()

function request(body: unknown = data, headers: Record<string, string> = {}) {
	return new NextRequest("https://admin.example.com/api/match-play-signups", {
		method: "POST",
		body: JSON.stringify(body),
		headers: {
			"content-type": "application/json",
			"x-contact-secret": "shared-secret",
			"x-contact-ip": "192.0.2.1",
			...headers,
		},
	})
}

beforeEach(() => {
	vi.stubEnv("CONTACT_FORM_SECRET", "shared-secret")
	vi.stubEnv("TURNSTILE_SECRET_KEY", "private-key")
	vi.stubEnv("TURNSTILE_HOSTNAMES", "mpga.net")
	vi.stubGlobal("fetch", fetchMock)
	fetchMock.mockResolvedValue(
		Response.json({ success: true, hostname: "mpga.net", action: "match-play-signup" }),
	)
	store.mockResolvedValue(stored)
	notify.mockResolvedValue(undefined)
	confirm.mockResolvedValue(undefined)
})
afterEach(() => {
	vi.unstubAllEnvs()
	vi.unstubAllGlobals()
	vi.resetAllMocks()
})

describe("match play sign-up endpoint", () => {
	it("blocks requests that don't come from the public server", async () => {
		expect((await POST(request(data, { "x-contact-secret": "wrong" }))).status).toBe(403)
		expect(store).not.toHaveBeenCalled()
	})

	it("swallows the honeypot without verifying or storing", async () => {
		expect((await POST(request({ ...data, website: "spam.example" }))).status).toBe(200)
		expect(fetchMock).not.toHaveBeenCalled()
		expect(store).not.toHaveBeenCalled()
	})

	it("rejects a contact-form token, before looking at any sign-ups", async () => {
		fetchMock.mockResolvedValue(
			Response.json({ success: true, hostname: "mpga.net", action: "contact" }),
		)
		expect((await POST(request())).status).toBe(400)
		expect(store).not.toHaveBeenCalled()
	})

	it("stores, then emails the committee and the submitter", async () => {
		expect((await POST(request())).status).toBe(200)
		expect(store).toHaveBeenCalledOnce()
		expect(notify).toHaveBeenCalledWith(expect.objectContaining({ clubName: "Keller", year: 2027 }))
		expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ to: "pat@example.com" }))
	})

	it("still reports success when an email fails, since the sign-up is saved", async () => {
		notify.mockRejectedValue(new Error("smtp down"))
		const spy = vi.spyOn(console, "error").mockImplementation(() => {})
		expect((await POST(request())).status).toBe(200)
		spy.mockRestore()
	})

	it("asks for confirmation without emailing anyone", async () => {
		const matches = [{ division: "12-Man", flight: "A", submittedOn: "2027-01-03" }]
		store.mockResolvedValue({ kind: "needsConfirmation", matches })
		const response = await POST(request())
		expect(await response.json()).toEqual({ needsConfirmation: true, matches })
		expect(notify).not.toHaveBeenCalled()
	})

	it.each([
		[{ kind: "closed" }, 409],
		[{ kind: "limited" }, 429],
		[{ kind: "invalid", error: "Choose your club." }, 400],
		[{ kind: "duplicate" }, 200],
	])("maps %o to HTTP %i without emailing", async (result, status) => {
		store.mockResolvedValue(result)
		expect((await POST(request())).status).toBe(status)
		expect(notify).not.toHaveBeenCalled()
		expect(confirm).not.toHaveBeenCalled()
	})
})
