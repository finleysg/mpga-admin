"use server"

import type { ActionResult } from "@mpga/types"

import { db } from "@/lib/db"
import {
	addSignupOption,
	copySignupOptions,
	deleteSignupOption,
	getSignupSettings,
	moveSignupOption,
	saveSignupWindow,
	setSignupOptionSenior,
	type SignupSettings,
} from "@/lib/match-play-signup/settings"
import { requireAuth } from "@/lib/require-auth"
import { revalidatePublicSite } from "@/lib/revalidate"

const UNAUTHORIZED = { success: false, error: "Unauthorized" } as const

async function run<T>(
	what: string,
	fn: (userId: string) => Promise<{ ok: true; data: T } | { ok: false; error: string }>,
	refreshPublic = true,
): Promise<ActionResult<T>> {
	const userId = await requireAuth()
	if (!userId) return UNAUTHORIZED
	try {
		const result = await fn(userId)
		if (!result.ok) return { success: false, error: result.error }
		if (refreshPublic) await revalidatePublicSite("/match-play", "layout")
		return { success: true, data: result.data }
	} catch (error) {
		console.error(`Failed to ${what}:`, error)
		return { success: false, error: `Failed to ${what}` }
	}
}

export async function getSignupSettingsAction(year: number): Promise<ActionResult<SignupSettings>> {
	return run(
		"load sign-up settings",
		async () => ({ ok: true, data: await getSignupSettings(db, year) }),
		false,
	)
}

export async function saveSignupWindowAction(input: {
	year: number
	opensOn: string
	closesOn: string
}): Promise<ActionResult> {
	return run("save the sign-up dates", (userId) => saveSignupWindow(db, userId, input))
}

export async function addSignupOptionAction(input: {
	year: number
	division: string
	flight: string
	isSenior: boolean
}): Promise<ActionResult<{ id: number }>> {
	return run("add the option", () => addSignupOption(db, input))
}

export async function deleteSignupOptionAction(id: number): Promise<ActionResult> {
	return run("remove the option", () => deleteSignupOption(db, id))
}

export async function moveSignupOptionAction(id: number, direction: -1 | 1): Promise<ActionResult> {
	return run("reorder the options", () => moveSignupOption(db, id, direction === -1 ? -1 : 1))
}

export async function setSignupOptionSeniorAction(
	id: number,
	isSenior: boolean,
): Promise<ActionResult> {
	return run("update the option", () => setSignupOptionSenior(db, id, isSenior))
}

export async function copySignupOptionsAction(
	fromYear: number,
	toYear: number,
): Promise<ActionResult<{ count: number }>> {
	return run("copy the options", () => copySignupOptions(db, fromYear, toYear))
}
