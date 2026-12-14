"use server"

import { isIP } from "node:net"

import { headers } from "next/headers"

import type { SignupFormInput, SignupFormResult } from "./types"

const ADMIN_API_URL =
	process.env.ADMIN_API_URL ?? process.env.NEXT_PUBLIC_ADMIN_URL ?? "http://localhost:4100"

const UNAVAILABLE = "Sign-up is temporarily unavailable. Please try again later."

// Forwards to the admin app, which verifies Turnstile, applies rate limits and stores the sign-up.
// Same trust model as the contact form: only this server knows the secret and the visitor's IP.
export async function submitSignup(data: SignupFormInput): Promise<SignupFormResult> {
	try {
		const secret = process.env.CONTACT_FORM_SECRET
		const ipHeader = process.env.CONTACT_CLIENT_IP_HEADER
		const incoming = await headers()
		// A single-IP header that the ingress proxy overwrites, never a client-supplied chain.
		const ip = ipHeader ? incoming.get(ipHeader)?.trim() : null
		if (!secret || !ip || !isIP(ip)) return { status: "error", error: UNAVAILABLE }

		const res = await fetch(`${ADMIN_API_URL}/api/match-play-signups`, {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				"x-contact-secret": secret,
				"x-contact-ip": ip,
			},
			signal: AbortSignal.timeout(20000),
			body: JSON.stringify(data),
		})
		const json = await res.json().catch(() => null)
		if (!res.ok) return { status: "error", error: json?.error ?? "Failed to send your sign-up" }
		if (json?.needsConfirmation) return { status: "confirm", matches: json.matches ?? [] }
		return { status: "sent" }
	} catch {
		return { status: "error", error: "Unable to reach the server. Please try again later." }
	}
}
