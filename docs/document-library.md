# Document library and public documents

How the admin site stores board documents and how they reach the public site. For the original
design and its decisions, see `plans/board-documents-plan.md`.

## Two kinds of document

|                      | Library file                                                                    | Public document                                                                                       |
| -------------------- | ------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| What it is           | The board's working copy, in folders, with version history                      | A row in the `document` table shown on the public site (tournament, match play or settings documents) |
| Where the bytes live | Private S3 bucket (`mpgagolf-library`), served by 5-minute signed links         | Public media bucket (`mpgagolf`, under `media/documents/`)                                            |
| Who sees it          | Library users: `board`, `admin`, `super_admin` (restricted folders narrow this) | Anyone                                                                                                |
| Managed at           | Admin → **Library** (`/library`)                                                | Tournament page documents card, Match Play → Documents, Settings → Documents                          |

**The library is the source of truth.** A public document is a **snapshot**: one version of a
library file copied into the public bucket. Later library versions don't change the public site
until someone publishes again.

The link between the two is the `library_publication` table: one row per public document,
pointing at the library version it shows.

## Getting a file onto a public document

The document dialogs (tournament, match play, settings) offer two tabs. Both end with the file in
the library and a snapshot on the document.

### Choose from library (default)

Pick an existing library file. Its current version is copied to the public bucket and linked to
the document. Files from restricted folders need a confirmation first.

### Upload new

The file is saved to the library first, then published to the document:

1. **Folder**, chosen automatically and created if missing:
   - tournament documents: `Tournaments/{tournament name}/{year}`
   - everything else: `{document type}/{year}` (or just `{document type}` when there's no year)
2. **Name**: the document's title plus the file's extension, e.g. `2026 Leaderboard.pdf`.
3. **Same name already there**: the upload becomes a **new version** of that file. Re-uploading a
   document's file therefore builds version history instead of making copies.
4. **Publish**: the new version is copied to the public bucket and linked to the document.

These are the same folder and naming rules the one-time import used, so uploads land beside the
imported history.

Code: `apps/admin/src/lib/library/document-upload.ts` (logic) and
`upload-document-file.ts` (the shared server-action body).

## Working in the library

- **Everyone with library access**: browse, search (file names and text inside PDF, Word, Excel,
  text, CSV and markdown), preview PDFs and images, download, upload, and upload new versions.
- **Document admins** (`admin`, `super_admin`) also: create, rename, move and delete folders;
  rename, move and delete files; restore an earlier version (adds a new version, history is kept);
  restrict a folder to chosen users; manage Trash; publish to public documents.
- **Uploading in the library** puts files in the folder you're viewing. Name clashes ask whether to
  add a new version or keep both (`Name (2).pdf`).
- **Delete** moves a file or folder to Trash, which admins can restore from. Nothing is purged.
- **Limits**: 5 MB per file. Allowed types: PDF, Word, Excel, PowerPoint, JPG, PNG, GIF, WebP,
  text, CSV, markdown. The type is checked from the file's contents.
- Every change is recorded in `library_audit`.

## Keeping public documents current

- A document's dialog shows which library file and version it was published from, and warns
  when a newer version exists.
- A library file's page lists everywhere it's published. **Re-publish latest** copies the current
  version to every document still showing an older one.

## Deleting

- **Deleting a public document** removes the document row, its `library_publication` link, and
  its public copy (unless another document uses the same object). The library file is untouched.
- **Deleting a library file** sends it to Trash. Public documents already published from it keep
  showing their snapshot.

## What documents don't affect

The tournament **History** page on the public site lists winners from the tournament winner
records. Uploading a results document doesn't change it; winners are entered separately.

## Environments

- Production: `S3_LIBRARY_BUCKET` and `S3_LIBRARY_REGION` must be set; the app refuses to serve
  library files without them.
- Development: without `S3_LIBRARY_BUCKET`, library files are stored on local disk
  (`.library-storage`, or `LIBRARY_LOCAL_DIR`).
- Integration tests for this area live in `apps/admin/src/lib/library/__tests__/` and need
  `TEST_DATABASE_PORT` (see the README).

## Key code

| Area                                            | Location                                                                    |
| ----------------------------------------------- | --------------------------------------------------------------------------- |
| Schema                                          | `packages/database/src/schema/library.ts`                                   |
| Library service (uploads, versions, reads)      | `apps/admin/src/lib/library/service.ts`                                     |
| Admin actions (folders, moves, Trash, restrict) | `apps/admin/src/lib/library/admin.ts`                                       |
| Publishing and re-publishing                    | `apps/admin/src/lib/library/publish.ts`                                     |
| Upload new → library → publish                  | `apps/admin/src/lib/library/document-upload.ts`                             |
| Folder access rules                             | `apps/admin/src/lib/library/access.ts`                                      |
| One-time import of legacy documents             | `apps/admin/src/lib/library/import-documents.ts`, `/admin/import-documents` |
| Library pages                                   | `apps/admin/src/app/(dashboard)/library/`                                   |
| Document dialog file picker                     | `apps/admin/src/components/library/document-file-source.tsx`                |
