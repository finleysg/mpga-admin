// @vitest-environment node
import {
	document,
	libraryFile,
	libraryFileVersion,
	libraryFolder,
	libraryPublication,
	tournament,
	type Database,
} from "@mpga/database"
import { eq, sql } from "drizzle-orm"
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest"

import type { Viewer } from "../access"
import { uploadToDocument } from "../document-upload"
import { MemoryLibraryStorage } from "../storage"
import { LOCK_WAIT_MS, openLibraryTestDb } from "./test-db"

const pdf = (body: string) => new TextEncoder().encode(`%PDF-1.7 ${body}`)

const admin: Viewer = { id: "upload-admin", isDocumentAdmin: true }
const member: Viewer = { id: "upload-member", isDocumentAdmin: false }
const TOURNAMENT = "Upload Test Public Links"

// Runs only against the disposable integration schema, never the application database.
describe.skipIf(!process.env.TEST_DATABASE_PORT)("uploading a document's file (MySQL)", () => {
	let db: Database
	let close: () => Promise<void>
	let storage: MemoryLibraryStorage
	let tournamentId: number

	beforeAll(async () => {
		;({ db, close } = await openLibraryTestDb())
	}, LOCK_WAIT_MS)

	afterAll(async () => {
		await db.execute(
			sql`DELETE FROM document WHERE tournamentId IN (SELECT id FROM tournament WHERE name = ${TOURNAMENT})`,
		)
		await db.delete(tournament).where(eq(tournament.name, TOURNAMENT))
		await close()
	})

	beforeEach(async () => {
		storage = new MemoryLibraryStorage()
		await db.execute(sql`SET FOREIGN_KEY_CHECKS = 0`)
		for (const table of [
			"library_publication",
			"library_file_text",
			"library_file_version",
			"library_file",
			"library_folder_member",
			"library_folder",
			"library_audit",
			"document",
		]) {
			await db.execute(sql.raw(`TRUNCATE TABLE ${table}`))
		}
		await db.execute(sql`SET FOREIGN_KEY_CHECKS = 1`)
		await db.delete(tournament).where(eq(tournament.name, TOURNAMENT))
		const [t] = await db.insert(tournament).values({ name: TOURNAMENT, description: "test" })
		tournamentId = t.insertId
	})

	async function addDocument(values: {
		title: string
		documentType: string
		year: number | null
		tournament: boolean
	}) {
		const [doc] = await db.insert(document).values({
			...values,
			tournamentId: values.tournament ? tournamentId : null,
			lastUpdate: "2026-01-01 00:00:00",
			createdBy: admin.id,
		})
		return doc.insertId
	}

	async function folderNames(id: number): Promise<string[]> {
		const names: string[] = []
		for (let current: number | null = id; current !== null; ) {
			const [row] = await db.select().from(libraryFolder).where(eq(libraryFolder.id, current))
			names.unshift(row!.name)
			current = row!.parentId
		}
		return names
	}

	it("saves a tournament document's file to the library and publishes it", async () => {
		const documentId = await addDocument({
			title: "2026 Leaderboard",
			documentType: "Results",
			year: 2026,
			tournament: true,
		})

		const result = await uploadToDocument(db, storage, admin, {
			documentId,
			fileName: "leaderboard-final.pdf",
			bytes: pdf("v1"),
		})
		if (!result.ok) throw new Error(result.error)

		expect(result.data.name).toBe("2026 Leaderboard.pdf")
		expect(result.data.versionNo).toBe(1)
		const [file] = await db.select().from(libraryFile).where(eq(libraryFile.id, result.data.fileId))
		expect(await folderNames(file!.folderId)).toEqual(["Tournaments", TOURNAMENT, "2026"])

		const [doc] = await db.select().from(document).where(eq(document.id, documentId))
		expect(doc!.file).toBe(result.data.file)
		expect(storage.publicObjects.has(`media/${result.data.file}`)).toBe(true)
		const [link] = await db
			.select()
			.from(libraryPublication)
			.where(eq(libraryPublication.documentId, documentId))
		expect(link!.versionId).toBe(result.data.versionId)
	})

	it("adds a new version when the same document's file is uploaded again", async () => {
		const documentId = await addDocument({
			title: "2026 Leaderboard",
			documentType: "Results",
			year: 2026,
			tournament: true,
		})
		const first = await uploadToDocument(db, storage, admin, {
			documentId,
			fileName: "a.pdf",
			bytes: pdf("v1"),
		})
		const second = await uploadToDocument(db, storage, admin, {
			documentId,
			fileName: "b.pdf",
			bytes: pdf("v2"),
		})
		if (!first.ok || !second.ok) throw new Error("upload failed")

		expect(second.data.fileId).toBe(first.data.fileId)
		expect(second.data.versionNo).toBe(2)
		expect(await db.select().from(libraryFile)).toHaveLength(1)
		expect(await db.select().from(libraryFileVersion)).toHaveLength(2)
		const [link] = await db
			.select()
			.from(libraryPublication)
			.where(eq(libraryPublication.documentId, documentId))
		expect(link!.versionId).toBe(second.data.versionId)
	})

	it("files tournament documents by tournament and year, others by type and year", async () => {
		const tournamentDoc = await addDocument({
			title: "Entry Form",
			documentType: "Registration",
			year: 2026,
			tournament: true,
		})
		const settingsDoc = await addDocument({
			title: "Bylaws",
			documentType: "Governance",
			year: null,
			tournament: false,
		})
		const matchPlayDoc = await addDocument({
			title: "Match Play Rules",
			documentType: "Match Play",
			year: 2026,
			tournament: false,
		})
		const paths: string[][] = []
		for (const documentId of [tournamentDoc, settingsDoc, matchPlayDoc]) {
			const result = await uploadToDocument(db, storage, admin, {
				documentId,
				fileName: "x.pdf",
				bytes: pdf("x"),
			})
			if (!result.ok) throw new Error(result.error)
			paths.push(result.data.folderPath)
		}

		expect(paths).toEqual([
			["Tournaments", TOURNAMENT, "2026"],
			["Governance"],
			["Match Play", "2026"],
		])
		// One live folder per name: Tournaments, the tournament, 2026, Governance, Match Play, 2026.
		expect(await db.select().from(libraryFolder)).toHaveLength(6)
	})

	it("rejects members who aren't document admins and unsupported files", async () => {
		const documentId = await addDocument({
			title: "Results",
			documentType: "Results",
			year: 2026,
			tournament: true,
		})
		const forbidden = await uploadToDocument(db, storage, member, {
			documentId,
			fileName: "a.pdf",
			bytes: pdf("v1"),
		})
		expect(forbidden).toMatchObject({ ok: false, code: "forbidden" })

		const invalid = await uploadToDocument(db, storage, admin, {
			documentId,
			fileName: "page.html",
			bytes: new TextEncoder().encode("<html></html>"),
		})
		expect(invalid).toMatchObject({ ok: false, code: "invalid" })
		expect(await db.select().from(libraryFile)).toHaveLength(0)
	})
})
