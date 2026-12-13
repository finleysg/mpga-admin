"use server"

import type { ActionResult } from "@mpga/types"

import {
	deleteDocument,
	listDocuments,
	type DocumentData,
	saveDocument,
	type SaveDocumentInput,
} from "@/lib/documents"
import { uploadDocumentFileToLibrary } from "@/lib/library/upload-document-file"
import { requireAuth } from "@/lib/require-auth"
import { revalidatePublicSite } from "@/lib/revalidate"

function revalidateTournamentYearPage(systemName: string) {
	return revalidatePublicSite(`/tournaments/${systemName}`, "layout")
}

export async function listDocumentsAction(
	tournamentId: number,
	year: number,
): Promise<ActionResult<DocumentData[]>> {
	const userId = await requireAuth()
	if (!userId) {
		return { success: false, error: "Unauthorized" }
	}

	try {
		const data = await listDocuments(tournamentId, year)
		return { success: true, data }
	} catch (error) {
		console.error("Failed to list documents:", error)
		return { success: false, error: "Failed to list documents" }
	}
}

export async function saveDocumentAction(
	data: SaveDocumentInput & { systemName: string },
): Promise<ActionResult<{ id: number }>> {
	const userId = await requireAuth()
	if (!userId) {
		return { success: false, error: "Unauthorized" }
	}

	if (!data.title.trim()) {
		return { success: false, error: "Title is required" }
	}

	try {
		const id = await saveDocument(data, userId)
		await revalidateTournamentYearPage(data.systemName)
		return { success: true, data: { id } }
	} catch (error) {
		console.error("Failed to save document:", error)
		return { success: false, error: "Failed to save document" }
	}
}

export async function deleteDocumentAction(id: number, systemName: string): Promise<ActionResult> {
	const userId = await requireAuth()
	if (!userId) {
		return { success: false, error: "Unauthorized" }
	}

	try {
		await deleteDocument(id)
		await revalidateTournamentYearPage(systemName)
		return { success: true }
	} catch (error) {
		console.error("Failed to delete document:", error)
		return { success: false, error: "Failed to delete document" }
	}
}

export async function uploadDocumentFileAction(
	formData: FormData,
): Promise<ActionResult<{ file: string }>> {
	const result = await uploadDocumentFileToLibrary(formData)
	const systemName = formData.get("systemName")
	if (result.success && typeof systemName === "string" && systemName) {
		await revalidateTournamentYearPage(systemName)
	}
	return result
}
