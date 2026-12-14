import { contactGuard } from "@mpga/database"
import type { Database } from "@mpga/database"
import { and, eq, gt, gte, lt, sql } from "drizzle-orm"

import { db } from "./db"

// Rate limits for the public forms (contact, match play sign-up). Counters live in MySQL, so
// concurrent requests and several containers can't get past them.

type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0]

export interface GuardLimit {
	/** Already hashed or otherwise free of personal data. */
	key: string
	max: number
	ttl: number
	/** A limit of 1 used to swallow exact re-submissions instead of reporting a rate limit. */
	duplicate?: boolean
}

export type GuardResult = "ok" | "limited" | "duplicate"

function isDeadlock(error: unknown): boolean {
	for (let e: unknown = error, depth = 0; e && depth < 5; depth++) {
		const err = e as { code?: string; errno?: number; cause?: unknown }
		if (err.code === "ER_LOCK_DEADLOCK" || err.errno === 1213) return true
		e = err.cause
	}
	return false
}

/**
 * Run a guarded write, retrying once if InnoDB picks it as a deadlock victim. Pruning expired
 * counters can collide with a request resetting the same expired counter; the retry sees the
 * row's new state, and the transaction re-checks every limit, so a retry can't double count.
 */
export async function withDeadlockRetry<T>(fn: () => Promise<T>): Promise<T> {
	try {
		return await fn()
	} catch (error) {
		if (!isDeadlock(error)) throw error
		return fn()
	}
}

/**
 * Drop a batch of expired counters, by the real clock. Best effort: a skipped round is harmless,
 * since live checks ignore expired rows anyway. Separate transaction to avoid gap locks on inserts.
 */
export async function pruneGuards(database: Database = db) {
	try {
		await database.transaction(
			async (tx) => {
				await tx.delete(contactGuard).where(lt(contactGuard.expiresAt, new Date())).limit(100)
			},
			{ isolationLevel: "read committed" },
		)
	} catch (error) {
		if (!isDeadlock(error)) throw error
	}
}

/**
 * Check every limit and, only if none is reached, count this request against all of them.
 * Call inside a READ COMMITTED transaction; the counters stay locked until it commits, so the
 * caller's own writes are counted atomically with the check.
 */
export async function reserveGuards(
	tx: Tx,
	limits: GuardLimit[],
	now = new Date(),
): Promise<GuardResult> {
	// Lock in a fixed order so concurrent requests can't deadlock.
	const ordered = [...limits].sort((a, b) => a.key.localeCompare(b.key))
	const rows = []
	for (const limit of ordered) {
		await tx
			.insert(contactGuard)
			.values({ key: limit.key, count: 0, expiresAt: new Date(now.getTime() + limit.ttl) })
			.onDuplicateKeyUpdate({ set: { key: sql`${contactGuard.key}` } })
		const [row] = await tx
			.select()
			.from(contactGuard)
			.where(eq(contactGuard.key, limit.key))
			.for("update")
		if (!row) throw new Error("Missing request guard")
		const live = row.expiresAt > now
		rows.push({
			...limit,
			count: live ? row.count : 0,
			expiresAt: live ? row.expiresAt : new Date(now.getTime() + limit.ttl),
		})
	}
	if (rows.some((r) => r.duplicate && r.count >= r.max)) return "duplicate"
	if (rows.some((r) => r.count >= r.max)) return "limited"
	for (const row of rows) {
		await tx
			.update(contactGuard)
			.set({ count: row.count + 1, expiresAt: row.expiresAt })
			.where(eq(contactGuard.key, row.key))
	}
	return "ok"
}

/** True when a live counter for `key` has already reached `max`. Reads only; counts nothing. */
export async function guardReached(tx: Tx, key: string, max: number, now = new Date()) {
	const [row] = await tx
		.select({ key: contactGuard.key })
		.from(contactGuard)
		.where(
			and(eq(contactGuard.key, key), gt(contactGuard.expiresAt, now), gte(contactGuard.count, max)),
		)
		.limit(1)
	return !!row
}
