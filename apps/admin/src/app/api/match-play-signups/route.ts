import { NextRequest, NextResponse } from "next/server"

import { contactIp, trustedContactRequest, verifyContactToken } from "@/lib/contact-protection"
import { db } from "@/lib/db"
import { sendSignupConfirmationEmail, sendSignupNotificationEmail } from "@/lib/email"
import { signupSchema } from "@/lib/match-play-signup/schema"
import { storeSignup } from "@/lib/match-play-signup/store"

const MAX_BODY = 32000

// Receives match play sign-ups forwarded by the public site's server action. Same trust model as
// /api/messages: only the public server knows the shared secret and supplies the visitor's IP.
export async function POST(request: NextRequest) {
	if (!trustedContactRequest(request.headers)) {
		return NextResponse.json({ error: "Forbidden" }, { status: 403 })
	}
	const ip = contactIp(request.headers)
	if (!ip) return NextResponse.json({ error: "Unable to verify request" }, { status: 400 })

	let body: unknown
	try {
		const text = await request.text()
		if (text.length > MAX_BODY)
			return NextResponse.json({ error: "Sign-up is too large" }, { status: 413 })
		body = JSON.parse(text)
	} catch {
		return NextResponse.json({ error: "Invalid request body" }, { status: 400 })
	}

	const parsed = signupSchema.safeParse(body)
	if (!parsed.success) {
		return NextResponse.json(
			{ error: "Please check the form and complete verification." },
			{ status: 400 },
		)
	}
	const data = parsed.data
	if (data.website) return NextResponse.json({ success: true })
	// Verify before reading any sign-up data, so the duplicate check can't be used to probe it.
	if (!(await verifyContactToken(data.turnstileToken, ip, "match-play-signup"))) {
		return NextResponse.json({ error: "Verification failed. Please try again." }, { status: 400 })
	}

	try {
		const result = await storeSignup(db, data, ip)
		switch (result.kind) {
			case "closed":
				return NextResponse.json({ error: "Match play sign-up is closed." }, { status: 409 })
			case "invalid":
				return NextResponse.json({ error: result.error }, { status: 400 })
			case "limited":
				return NextResponse.json(
					{ error: "Too many sign-ups. Please wait an hour before trying again." },
					{ status: 429, headers: { "Retry-After": "3600" } },
				)
			case "needsConfirmation":
				return NextResponse.json({ needsConfirmation: true, matches: result.matches })
			case "duplicate":
				return NextResponse.json({ success: true })
			case "stored":
				break
		}

		// Saved: a failed email must not turn into an error the submitter retries.
		const notify = [
			sendSignupNotificationEmail({
				year: data.year,
				clubName: result.clubName,
				submitterName: data.submitterName,
				submitterEmail: data.submitterEmail,
				entries: result.entries,
			}),
			sendSignupConfirmationEmail({
				to: data.submitterEmail,
				year: data.year,
				clubName: result.clubName,
				submitterName: data.submitterName,
				entries: result.entries,
			}),
		]
		for (const outcome of await Promise.allSettled(notify)) {
			if (outcome.status === "rejected")
				console.error("Match play sign-up email failed:", outcome.reason)
		}
		return NextResponse.json({ success: true })
	} catch (err) {
		console.error("Failed to process match play sign-up:", err)
		return NextResponse.json({ error: "Failed to save your sign-up" }, { status: 500 })
	}
}
