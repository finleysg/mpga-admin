import { after } from "next/server"

import { db } from "@/lib/db"

import { indexVersion } from "./search"

/** Extract searchable text after the response is sent, so uploads stay quick. */
export function scheduleIndexing(versionId: number, name: string, bytes: Uint8Array) {
	after(async () => {
		try {
			await indexVersion(db, versionId, name, bytes)
		} catch (error) {
			console.error(`Indexing ${name} for search failed:`, error)
		}
	})
}
