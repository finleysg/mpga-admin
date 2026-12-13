import type { ActionResult } from "@mpga/types"

import { db } from "@/lib/db"
import { requireDocumentAdmin } from "@/lib/require-auth"

import { uploadToDocument } from "./document-upload"
import { scheduleIndexing } from "./indexing"
import { getLibraryStorage } from "./storage"

/**
 * Shared body of the document "Upload new" server actions (tournament, match play, settings):
 * reads the form, saves the file to the library and publishes it to the document.
 */
export async function uploadDocumentFileToLibrary(
	formData: FormData,
): Promise<ActionResult<{ file: string }>> {
	const viewer = await requireDocumentAdmin()
	if (!viewer) return { success: false, error: "Unauthorized" }

	const file = formData.get("file")
	const docId = Number(formData.get("documentId"))
	if (!(file instanceof File) || !Number.isInteger(docId) || docId <= 0) {
		return { success: false, error: "File and document ID are required" }
	}

	try {
		const bytes = new Uint8Array(await file.arrayBuffer())
		const result = await uploadToDocument(db, getLibraryStorage(), viewer, {
			documentId: docId,
			fileName: file.name,
			bytes,
		})
		if (!result.ok) return { success: false, error: result.error }
		scheduleIndexing(result.data.versionId, result.data.name, bytes)
		return { success: true, data: { file: result.data.file } }
	} catch (error) {
		console.error("Failed to upload document file:", error)
		return { success: false, error: "Failed to upload file" }
	}
}
