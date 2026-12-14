// @vitest-environment node
import { describe, expect, it, vi } from "vitest"

vi.mock("../db", () => ({ db: {} }))
import { withDeadlockRetry } from "../request-guard"

const deadlock = Object.assign(new Error("Deadlock found"), {
	code: "ER_LOCK_DEADLOCK",
	errno: 1213,
})

describe("withDeadlockRetry", () => {
	it("retries once when InnoDB picks the transaction as a deadlock victim", async () => {
		const fn = vi.fn().mockRejectedValueOnce(deadlock).mockResolvedValueOnce("stored")
		await expect(withDeadlockRetry(fn)).resolves.toBe("stored")
		expect(fn).toHaveBeenCalledTimes(2)
	})

	it("recognises a deadlock wrapped by the driver", async () => {
		const wrapped = new Error("Failed query", { cause: deadlock })
		const fn = vi.fn().mockRejectedValueOnce(wrapped).mockResolvedValueOnce("ok")
		await expect(withDeadlockRetry(fn)).resolves.toBe("ok")
	})

	it("gives up after one retry, and never retries other errors", async () => {
		await expect(withDeadlockRetry(vi.fn().mockRejectedValue(deadlock))).rejects.toBe(deadlock)
		const other = new Error("Duplicate entry")
		const fn = vi.fn().mockRejectedValue(other)
		await expect(withDeadlockRetry(fn)).rejects.toBe(other)
		expect(fn).toHaveBeenCalledTimes(1)
	})
})
