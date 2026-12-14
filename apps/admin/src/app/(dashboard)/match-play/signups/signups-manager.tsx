"use client"

import {
	Badge,
	Button,
	EmptyState,
	SearchInput,
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
	toast,
} from "@mpga/ui"
import { ChevronRight, Download } from "lucide-react"
import Link from "next/link"
import { Fragment, useCallback, useEffect, useMemo, useState } from "react"

import { useYearSearchParam } from "@/hooks/use-table-search-params"
import type { SignupEntryRow } from "@/lib/match-play-signup/review"

import { AcceptDialog } from "./accept-dialog"
import { listSignupEntriesAction, setEntryStatusAction } from "./actions"

type Filter = "all" | "pending" | "accepted" | "placed" | "declined"

const FILTERS: { value: Filter; label: string }[] = [
	{ value: "all", label: "All" },
	{ value: "pending", label: "Pending" },
	{ value: "accepted", label: "Accepted, not placed" },
	{ value: "placed", label: "Placed" },
	{ value: "declined", label: "Declined" },
]

function stage(row: SignupEntryRow): Exclude<Filter, "all"> {
	if (row.status === "accepted") return row.teamId ? "placed" : "accepted"
	return row.status
}

const STAGE_BADGE: Record<
	Exclude<Filter, "all">,
	{ label: string; variant: "warning" | "success" | "secondary" | "outline" }
> = {
	pending: { label: "Pending", variant: "warning" },
	accepted: { label: "Accepted", variant: "success" },
	placed: { label: "Placed", variant: "secondary" },
	declined: { label: "Declined", variant: "outline" },
}

function csvCell(value: string | number | null | undefined) {
	const s = String(value ?? "")
	return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

function downloadCsv(rows: SignupEntryRow[], year: number) {
	const header = [
		"Club",
		"Division",
		"Flight",
		"Status",
		"Group",
		"Captain",
		"Captain email",
		"Captain phone",
		"Submitted by",
		"Submitter email",
		"Submitter phone",
		"Submitted",
		"Possible duplicate",
		"Notes",
	]
	const lines = rows.map((r) =>
		[
			r.clubName,
			r.division,
			r.flight,
			STAGE_BADGE[stage(r)].label,
			r.groupName,
			r.captainName,
			r.captainEmail,
			r.captainPhone,
			r.submitterName,
			r.submitterEmail,
			r.submitterPhone,
			new Date(r.submittedAt).toLocaleString("en-US", { timeZone: "America/Chicago" }),
			r.possibleDuplicateOfId ? "Yes" : "",
			r.notes,
		]
			.map(csvCell)
			.join(","),
	)
	const blob = new Blob([[header.join(","), ...lines].join("\n")], { type: "text/csv" })
	const url = URL.createObjectURL(blob)
	const a = document.createElement("a")
	a.href = url
	a.download = `match-play-signups-${year}.csv`
	a.click()
	URL.revokeObjectURL(url)
}

export function SignupsManager({ defaultYear }: { defaultYear: number }) {
	const [year, setYear] = useYearSearchParam(defaultYear)
	const [rows, setRows] = useState<SignupEntryRow[] | null>(null)
	const [filter, setFilter] = useState<Filter>("all")
	const [search, setSearch] = useState("")
	const [expanded, setExpanded] = useState<number | null>(null)
	const [accepting, setAccepting] = useState<SignupEntryRow | null>(null)
	const [mounted, setMounted] = useState(false)
	const yearOptions = Array.from({ length: 5 }, (_, i) => defaultYear - 3 + i)

	useEffect(() => setMounted(true), [])

	const load = useCallback(async (y: number) => {
		const result = await listSignupEntriesAction(y)
		if (result.success && result.data) setRows(result.data)
		else toast.error(result.error ?? "Failed to load sign-ups")
	}, [])

	useEffect(() => {
		setRows(null)
		load(year)
	}, [year, load])

	const counts = useMemo(() => {
		const c: Record<Filter, number> = { all: 0, pending: 0, accepted: 0, placed: 0, declined: 0 }
		for (const r of rows ?? []) {
			c.all++
			c[stage(r)]++
		}
		return c
	}, [rows])

	const visible = useMemo(() => {
		const q = search.trim().toLowerCase()
		return (rows ?? []).filter(
			(r) =>
				(filter === "all" || stage(r) === filter) &&
				(!q ||
					[r.clubName, r.captainName, r.submitterName, r.captainEmail, r.submitterEmail]
						.join(" ")
						.toLowerCase()
						.includes(q)),
		)
	}, [rows, filter, search])

	async function changeStatus(row: SignupEntryRow, status: "declined" | "pending") {
		const result = await setEntryStatusAction(row.id, status)
		if (!result.success) {
			toast.error(result.error ?? "Failed to update the entry")
			return
		}
		toast.success(status === "declined" ? "Entry declined" : "Entry moved back to pending")
		load(year)
	}

	return (
		<div className="space-y-4">
			<div className="flex flex-wrap items-center gap-3">
				<span className="text-sm font-medium text-gray-700">Year:</span>
				{mounted ? (
					<Select value={String(year)} onValueChange={(v) => setYear(Number(v))}>
						<SelectTrigger className="w-28">
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							{yearOptions.map((y) => (
								<SelectItem key={y} value={String(y)}>
									{y}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				) : (
					<div className="h-9 w-28 rounded-md border bg-transparent" />
				)}
				<div className="min-w-56 flex-1">
					<SearchInput
						variant="secondary"
						value={search}
						onChange={(e) => setSearch(e.target.value)}
						placeholder="Search club, captain or submitter"
						aria-label="Search sign-ups"
					/>
				</div>
				<Button
					variant="secondaryoutline"
					disabled={!visible.length}
					onClick={() => downloadCsv(visible, year)}
				>
					<Download className="mr-1 h-4 w-4" />
					Export CSV
				</Button>
			</div>

			<div className="flex flex-wrap gap-2" role="tablist" aria-label="Filter sign-ups">
				{FILTERS.map((f) => (
					<Button
						key={f.value}
						role="tab"
						aria-selected={filter === f.value}
						size="sm"
						variant={filter === f.value ? "secondary" : "ghost"}
						onClick={() => setFilter(f.value)}
					>
						{f.label} ({counts[f.value]})
					</Button>
				))}
			</div>

			{counts.accepted > 0 && (
				<p className="text-sm text-gray-600">
					Accepted entries become teams when you place them into a group on{" "}
					<Link
						href={`/match-play/teams/setup?year=${year}`}
						className="text-secondary-600 underline"
					>
						Team Setup
					</Link>
					.
				</p>
			)}

			{rows === null ? (
				<EmptyState message="Loading sign-ups..." />
			) : visible.length === 0 ? (
				<EmptyState
					message={rows.length === 0 ? `No sign-ups for ${year} yet.` : "No sign-ups match."}
				/>
			) : (
				<div className="overflow-x-auto rounded-md border">
					<Table>
						<TableHeader>
							<TableRow>
								<TableHead className="w-8" />
								<TableHead>Club</TableHead>
								<TableHead>Division</TableHead>
								<TableHead>Captain</TableHead>
								<TableHead>Submitted</TableHead>
								<TableHead>Status</TableHead>
								<TableHead className="text-right">Actions</TableHead>
							</TableRow>
						</TableHeader>
						<TableBody>
							{visible.map((r) => {
								const s = stage(r)
								const open = expanded === r.id
								return (
									<Fragment key={r.id}>
										<TableRow>
											<TableCell>
												<Button
													variant="ghost"
													size="icon"
													aria-label={open ? "Hide details" : "Show details"}
													aria-expanded={open}
													onClick={() => setExpanded(open ? null : r.id)}
												>
													<ChevronRight
														className={`h-4 w-4 transition-transform ${open ? "rotate-90" : ""}`}
													/>
												</Button>
											</TableCell>
											<TableCell className="font-medium">{r.clubName}</TableCell>
											<TableCell>
												{r.division} {r.flight}
												{r.possibleDuplicateOfId && (
													<Badge variant="warning" className="ml-2">
														Possible duplicate
													</Badge>
												)}
											</TableCell>
											<TableCell>{r.captainContactName ?? r.captainName}</TableCell>
											<TableCell>
												{new Date(r.submittedAt).toLocaleDateString("en-US", {
													timeZone: "America/Chicago",
												})}
											</TableCell>
											<TableCell>
												<Badge variant={STAGE_BADGE[s].variant}>{STAGE_BADGE[s].label}</Badge>
												{r.groupName && (
													<span className="ml-2 text-sm text-gray-600">{r.groupName}</span>
												)}
											</TableCell>
											<TableCell className="whitespace-nowrap text-right">
												{s === "pending" && (
													<>
														<Button size="sm" variant="secondary" onClick={() => setAccepting(r)}>
															Accept
														</Button>
														<Button
															size="sm"
															variant="ghost"
															onClick={() => changeStatus(r, "declined")}
														>
															Decline
														</Button>
													</>
												)}
												{(s === "accepted" || s === "declined") && (
													<Button
														size="sm"
														variant="ghost"
														onClick={() => changeStatus(r, "pending")}
													>
														Reopen
													</Button>
												)}
											</TableCell>
										</TableRow>
										{open && (
											<TableRow className="bg-gray-50">
												<TableCell />
												<TableCell colSpan={6}>
													<dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
														<div>
															<dt className="inline font-medium">Captain on form: </dt>
															<dd className="inline">
																{r.captainName}, {r.captainEmail}, {r.captainPhone}
															</dd>
														</div>
														<div>
															<dt className="inline font-medium">Submitted by: </dt>
															<dd className="inline">
																{r.submitterName}, {r.submitterEmail}, {r.submitterPhone}
															</dd>
														</div>
														<div>
															<dt className="inline font-medium">Submitted: </dt>
															<dd className="inline">
																{new Date(r.submittedAt).toLocaleString("en-US", {
																	timeZone: "America/Chicago",
																})}
															</dd>
														</div>
														{r.possibleDuplicateOfId && (
															<div>
																<dt className="inline font-medium">Duplicate check: </dt>
																<dd className="inline">
																	The club already had an entry for {r.division} {r.flight}; the
																	submitter confirmed this is an additional team.
																</dd>
															</div>
														)}
														{r.notes && (
															<div className="sm:col-span-2">
																<dt className="inline font-medium">Notes: </dt>
																<dd className="inline whitespace-pre-wrap">{r.notes}</dd>
															</div>
														)}
													</dl>
												</TableCell>
											</TableRow>
										)}
									</Fragment>
								)
							})}
						</TableBody>
					</Table>
				</div>
			)}

			<AcceptDialog
				entry={accepting}
				onClose={() => setAccepting(null)}
				onAccepted={() => {
					setAccepting(null)
					load(year)
				}}
			/>
		</div>
	)
}
