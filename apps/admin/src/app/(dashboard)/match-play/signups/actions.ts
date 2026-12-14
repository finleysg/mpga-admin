"use server"

import type { ActionResult } from "@mpga/types"

import { db } from "@/lib/db"
import {
	acceptEntry,
	type CaptainChoice,
	type CaptainSuggestion,
	listSignupEntries,
	setEntryStatus,
	type SignupEntryRow,
	suggestCaptainContacts,
} from "@/lib/match-play-signup/review"
import { requireAuth, requireAuthEmail } from "@/lib/require-auth"

const UNAUTHORIZED = { success: false, error: "Unauthorized" } as const

export async function listSignupEntriesAction(
	year: number,
): Promise<ActionResult<SignupEntryRow[]>> {
	if (!(await requireAuth())) return UNAUTHORIZED
	try {
		return { success: true, data: await listSignupEntries(db, year) }
	} catch (error) {
		console.error("Failed to list sign-ups:", error)
		return { success: false, error: "Failed to load sign-ups" }
	}
}

export async function suggestCaptainContactsAction(
	entryId: number,
): Promise<ActionResult<CaptainSuggestion[]>> {
	if (!(await requireAuth())) return UNAUTHORIZED
	try {
		return { success: true, data: await suggestCaptainContacts(db, entryId) }
	} catch (error) {
		console.error("Failed to suggest captain contacts:", error)
		return { success: false, error: "Failed to look up contacts" }
	}
}

export async function acceptEntryAction(
	entryId: number,
	captain: CaptainChoice,
): Promise<ActionResult<{ captainContactId: number }>> {
	const userId = await requireAuth()
	const email = await requireAuthEmail()
	if (!userId || !email) return UNAUTHORIZED
	try {
		const result = await acceptEntry(db, { id: userId, email }, entryId, captain)
		return result.ok
			? { success: true, data: result.data }
			: { success: false, error: result.error }
	} catch (error) {
		console.error("Failed to accept sign-up entry:", error)
		return { success: false, error: "Failed to accept the entry" }
	}
}

export async function setEntryStatusAction(
	entryId: number,
	status: "declined" | "pending",
): Promise<ActionResult> {
	const userId = await requireAuth()
	if (!userId) return UNAUTHORIZED
	try {
		const result = await setEntryStatus(
			db,
			userId,
			entryId,
			status === "declined" ? "declined" : "pending",
		)
		return result.ok ? { success: true } : { success: false, error: result.error }
	} catch (error) {
		console.error("Failed to update sign-up entry:", error)
		return { success: false, error: "Failed to update the entry" }
	}
}
