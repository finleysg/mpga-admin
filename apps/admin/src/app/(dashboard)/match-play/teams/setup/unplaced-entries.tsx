"use client"

import {
	Button,
	Card,
	CardContent,
	CardHeader,
	CardTitle,
	Select,
	SelectContent,
	SelectGroup,
	SelectItem,
	SelectLabel,
	SelectTrigger,
	SelectValue,
	toast,
} from "@mpga/ui"
import Link from "next/link"
import { useCallback, useEffect, useMemo, useState } from "react"

import type { UnplacedEntry } from "@/lib/match-play-signup/review"

import { type GroupWithTeams, listUnplacedEntriesAction, placeEntryAction } from "./actions"

/**
 * Groups that look like they belong to a division and flight: same player count ("8" in
 * "Senior 8-Man" and "Sr. 8-Man A North") and the flight as a separate word.
 */
export function suggestGroups<T extends { groupName: string }>(
	groups: readonly T[],
	entry: Pick<UnplacedEntry, "division" | "flight">,
): { suggested: T[]; others: T[] } {
	const count = entry.division.match(/\d+/)?.[0]
	const flight = entry.flight.toLowerCase()
	const suggested: T[] = []
	const others: T[] = []
	for (const g of groups) {
		const words = g.groupName.toLowerCase().split(/[^a-z0-9]+/)
		const fits = (!count || words.includes(count)) && words.includes(flight)
		;(fits ? suggested : others).push(g)
	}
	return { suggested, others }
}

export function UnplacedEntries({
	year,
	groups,
	onPlaced,
}: {
	year: number
	groups: GroupWithTeams[]
	onPlaced: () => void
}) {
	const [entries, setEntries] = useState<UnplacedEntry[]>([])
	const [chosen, setChosen] = useState<Record<number, string>>({})
	const [placing, setPlacing] = useState<number | null>(null)

	const load = useCallback(async () => {
		const result = await listUnplacedEntriesAction(year)
		setEntries(result.success && result.data ? result.data : [])
	}, [year])

	useEffect(() => {
		load()
	}, [load])

	const byFlight = useMemo(() => {
		const map = new Map<string, UnplacedEntry[]>()
		for (const e of entries) {
			const key = `${e.division} ${e.flight}`
			map.set(key, [...(map.get(key) ?? []), e])
		}
		return [...map.entries()]
	}, [entries])

	if (entries.length === 0) return null

	async function place(entry: UnplacedEntry) {
		const groupId = Number(chosen[entry.id])
		if (!groupId) return
		setPlacing(entry.id)
		try {
			const result = await placeEntryAction(entry.id, groupId)
			if (!result.success || !result.data) {
				toast.error(result.error ?? "Failed to place the entry")
				return
			}
			toast.success(`${entry.clubName} added to ${result.data.groupName}`)
			await load()
			onPlaced()
		} finally {
			setPlacing(null)
		}
	}

	return (
		<Card className="mb-6 border-secondary-200">
			<CardHeader>
				<CardTitle className="font-heading text-secondary-500">
					Accepted sign-ups not yet placed ({entries.length})
				</CardTitle>
				<p className="text-sm text-gray-600">
					Choose a group for each entry to create its team, with the captain from the sign-up. Save
					any unsaved group changes below first: placing reloads the groups. Review new sign-ups on{" "}
					<Link href={`/match-play/signups?year=${year}`} className="text-secondary-600 underline">
						Sign-ups
					</Link>
					.
				</p>
			</CardHeader>
			<CardContent className="space-y-4">
				{byFlight.map(([label, list]) => (
					<div key={label}>
						<h3 className="mb-2 font-heading text-sm font-semibold text-gray-700">{label}</h3>
						<ul className="divide-y divide-gray-100 rounded-md border">
							{list.map((entry) => {
								const { suggested, others } = suggestGroups(groups, entry)
								return (
									<li key={entry.id} className="flex flex-wrap items-center gap-3 p-3">
										<div className="min-w-48 flex-1">
											<div className="font-medium">{entry.clubName}</div>
											<div className="text-sm text-gray-600">
												Captain: {entry.captainContactName ?? "not set"}
											</div>
										</div>
										<Select
											value={chosen[entry.id] ?? ""}
											onValueChange={(v) => setChosen((c) => ({ ...c, [entry.id]: v }))}
										>
											<SelectTrigger
												className="w-56"
												aria-label={`Group for ${entry.clubName} ${label}`}
											>
												<SelectValue placeholder="Choose a group" />
											</SelectTrigger>
											<SelectContent>
												{suggested.length > 0 && (
													<SelectGroup>
														<SelectLabel>Suggested</SelectLabel>
														{suggested.map((g) => (
															<SelectItem key={g.id} value={String(g.id)}>
																{g.groupName}
															</SelectItem>
														))}
													</SelectGroup>
												)}
												{others.length > 0 && (
													<SelectGroup>
														<SelectLabel>
															{suggested.length > 0 ? "Other groups" : "Groups"}
														</SelectLabel>
														{others.map((g) => (
															<SelectItem key={g.id} value={String(g.id)}>
																{g.groupName}
															</SelectItem>
														))}
													</SelectGroup>
												)}
											</SelectContent>
										</Select>
										<Button
											variant="secondary"
											size="sm"
											disabled={!chosen[entry.id] || placing !== null}
											onClick={() => place(entry)}
										>
											Place
										</Button>
									</li>
								)
							})}
						</ul>
					</div>
				))}
			</CardContent>
		</Card>
	)
}
