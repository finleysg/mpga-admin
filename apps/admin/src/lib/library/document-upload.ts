import { document, tournament, type Database } from "@mpga/database"
import { eq } from "drizzle-orm"

import type { Viewer } from "./access"
import { fileExtension, validateFile } from "./file-types"
import { ensureFolderPath, fileNameFor, folderPathFor } from "./import-documents"
import { publishToDocument } from "./publish"
import { fail, lockTree, uploadFile, type LibraryResult } from "./service"
import type { LibraryStorage } from "./storage"

// "Upload new" on a tournament, match play or settings document. The file goes into the library
// first, in the folder the document import uses (Tournaments/{name}/{year}, or {type}/{year}),
// named after the document's title, and that version is then published to the document. So
// every public document has a library original. Uploading again for a document with the same
// title and type of file adds a new version of the same library file.

export interface DocumentUpload {
	/** Public key, the format `document.file` stores. */
	file: string
	fileId: number
	versionId: number
	versionNo: number
	/** Library file name. */
	name: string
	folderPath: string[]
}

export async function uploadToDocument(
	db: Database,
	storage: LibraryStorage,
	viewer: Viewer,
	input: { documentId: number; fileName: string; bytes: Uint8Array },
	now = new Date(),
): Promise<LibraryResult<DocumentUpload>> {
	if (!viewer.isDocumentAdmin) return fail("forbidden", "Only document admins can upload files.")

	// Check the upload as the member named it, so errors mention their file.
	const checked = validateFile(input.fileName, input.bytes)
	if (!checked.ok) return fail("invalid", checked.error)

	const [doc] = await db
		.select({
			title: document.title,
			documentType: document.documentType,
			year: document.year,
			tournamentName: tournament.name,
		})
		.from(document)
		.leftJoin(tournament, eq(tournament.id, document.tournamentId))
		.where(eq(document.id, input.documentId))
	if (!doc) return fail("not_found", "That document doesn't exist.")

	const folderPath = folderPathFor(doc)
	const folderId = await db.transaction(async (tx) => {
		await lockTree(tx)
		return ensureFolderPath(tx, viewer, folderPath, now, { documentId: input.documentId })
	})

	const uploaded = await uploadFile(
		db,
		storage,
		viewer,
		{
			folderId,
			name: fileNameFor(doc.title, fileExtension(input.fileName)),
			bytes: input.bytes,
			mode: "newVersion",
		},
		now,
	)
	if (!uploaded.ok) return uploaded

	const published = await publishToDocument(
		db,
		storage,
		viewer,
		{
			documentId: input.documentId,
			fileId: uploaded.data.fileId,
			versionId: uploaded.data.versionId,
		},
		now,
	)
	if (!published.ok) return published

	return {
		ok: true,
		data: { ...uploaded.data, file: published.data.file, folderPath },
	}
}
