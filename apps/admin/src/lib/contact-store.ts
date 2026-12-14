import { message } from "@mpga/database"

import { contactKey, type ContactSubmission } from "./contact-protection"
import { db } from "./db"
import { pruneGuards, reserveGuards, withDeadlockRetry } from "./request-guard"

const WINDOW_MS = 10 * 60 * 1000

// Locks and reservations live in MySQL, so concurrent requests and multiple
// containers cannot bypass the limits or send duplicate notifications.
export async function storeContact(data: ContactSubmission, ip: string) {
	const now = new Date()
	await pruneGuards()
	return withDeadlockRetry(() =>
		db.transaction(
			async (tx) => {
				const guard = await reserveGuards(
					tx,
					[
						{ key: `ip:${contactKey(ip)}`, max: 3, ttl: WINDOW_MS },
						{ key: `email:${contactKey(data.contactEmail)}`, max: 3, ttl: WINDOW_MS },
						{
							key: `duplicate:${contactKey(JSON.stringify([data.contactEmail, data.message]))}`,
							max: 1,
							ttl: 24 * 60 * 60 * 1000,
							duplicate: true,
						},
					],
					now,
				)
				if (guard !== "ok")
					return guard === "duplicate" ? ("duplicate" as const) : ("limited" as const)
				await tx.insert(message).values({
					messageDate: now.toISOString().slice(0, 23).replace("T", " "),
					contactName: data.contactName,
					contactEmail: data.contactEmail,
					contactPhone: data.contactPhone,
					course: data.course || null,
					message: data.message,
				})
				return "stored" as const
			},
			{ isolationLevel: "read committed" },
		),
	)
}
