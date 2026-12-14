"use client"

import {
	formatSignupDate,
	optionLabel,
	signupWindowStatus,
	type SignupWindowStatus,
} from "@mpga/types"
import {
	Badge,
	Button,
	Card,
	CardContent,
	CardHeader,
	CardTitle,
	Checkbox,
	EmptyState,
	Input,
	Label,
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
	toast,
} from "@mpga/ui"
import { ArrowDown, ArrowUp, Copy, Plus, Trash2 } from "lucide-react"
import { useCallback, useEffect, useState } from "react"

import type { SignupSettings } from "@/lib/match-play-signup/settings"

import {
	addSignupOptionAction,
	copySignupOptionsAction,
	deleteSignupOptionAction,
	getSignupSettingsAction,
	moveSignupOptionAction,
	saveSignupWindowAction,
	setSignupOptionSeniorAction,
} from "./actions"

const STATUS_BADGE: Record<
	SignupWindowStatus,
	{ label: string; variant: "success" | "warning" | "secondary" }
> = {
	open: { label: "Open now", variant: "success" },
	upcoming: { label: "Not open yet", variant: "warning" },
	closed: { label: "Closed", variant: "secondary" },
}

export function SignupSettingsManager({ initialYear }: { initialYear: number }) {
	const [mounted, setMounted] = useState(false)
	const [year, setYear] = useState(initialYear)
	const [settings, setSettings] = useState<SignupSettings | null>(null)
	const [opensOn, setOpensOn] = useState("")
	const [closesOn, setClosesOn] = useState("")
	const [savingWindow, setSavingWindow] = useState(false)
	const [division, setDivision] = useState("")
	const [flight, setFlight] = useState("")
	const [isSenior, setIsSenior] = useState(false)
	const [busy, setBusy] = useState(false)
	const yearOptions = Array.from({ length: 5 }, (_, i) => initialYear - 2 + i)

	useEffect(() => setMounted(true), [])

	const load = useCallback(async (y: number) => {
		const result = await getSignupSettingsAction(y)
		if (result.success && result.data) {
			setSettings(result.data)
			setOpensOn(result.data.window?.opensOn ?? `${y}-01-01`)
			setClosesOn(result.data.window?.closesOn ?? "")
		} else {
			toast.error(result.error ?? "Failed to load sign-up settings")
		}
	}, [])

	useEffect(() => {
		setSettings(null)
		load(year)
	}, [year, load])

	async function act(action: Promise<{ success: boolean; error?: string }>, done?: string) {
		setBusy(true)
		try {
			const result = await action
			if (!result.success) {
				toast.error(result.error ?? "Something went wrong")
				return false
			}
			if (done) toast.success(done)
			await load(year)
			return true
		} finally {
			setBusy(false)
		}
	}

	async function saveWindow(e: React.FormEvent) {
		e.preventDefault()
		setSavingWindow(true)
		try {
			await act(saveSignupWindowAction({ year, opensOn, closesOn }), "Sign-up dates saved")
		} finally {
			setSavingWindow(false)
		}
	}

	async function addOption(e: React.FormEvent) {
		e.preventDefault()
		const added = await act(
			addSignupOptionAction({ year, division, flight, isSenior }),
			`${division.trim()} ${flight.trim().toUpperCase()} added`,
		)
		// Keep the division and senior flag: the next option is usually another flight of it.
		if (added) setFlight("")
	}

	const status = settings?.window ? signupWindowStatus({ year, ...settings.window }) : null

	return (
		<div className="space-y-6">
			<div className="flex items-center gap-2">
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
			</div>

			<Card>
				<CardHeader>
					<CardTitle className="flex flex-wrap items-center gap-3 font-heading text-secondary-500">
						Sign-up dates for {year}
						{status && (
							<Badge variant={STATUS_BADGE[status].variant}>{STATUS_BADGE[status].label}</Badge>
						)}
					</CardTitle>
				</CardHeader>
				<CardContent>
					<form onSubmit={saveWindow} className="flex flex-wrap items-end gap-4">
						<div className="space-y-1">
							<Label htmlFor="opensOn">Opens</Label>
							<Input
								id="opensOn"
								type="date"
								value={opensOn}
								onChange={(e) => setOpensOn(e.target.value)}
								className="w-44"
								required
							/>
						</div>
						<div className="space-y-1">
							<Label htmlFor="closesOn">Closes (last day)</Label>
							<Input
								id="closesOn"
								type="date"
								value={closesOn}
								onChange={(e) => setClosesOn(e.target.value)}
								className="w-44"
								required
							/>
						</div>
						<Button
							type="submit"
							variant="secondary"
							disabled={savingWindow || !opensOn || !closesOn}
						>
							Save dates
						</Button>
					</form>
					<p className="mt-3 text-sm text-gray-600">
						{settings?.window
							? `The public form is open from 12:00 am on ${formatSignupDate(settings.window.opensOn)} through 11:59 pm on ${formatSignupDate(settings.window.closesOn)}, Central time.`
							: "No dates set: the public sign-up form stays closed for this year."}
					</p>
				</CardContent>
			</Card>

			<Card>
				<CardHeader>
					<CardTitle className="font-heading text-secondary-500">
						Divisions and flights for {year}
					</CardTitle>
				</CardHeader>
				<CardContent className="space-y-4">
					<form onSubmit={addOption} className="flex flex-wrap items-end gap-3">
						<div className="space-y-1">
							<Label htmlFor="division">Division</Label>
							<Input
								id="division"
								value={division}
								onChange={(e) => setDivision(e.target.value)}
								placeholder="e.g. Senior 8-Man"
								className="w-48"
							/>
						</div>
						<div className="space-y-1">
							<Label htmlFor="flight">Flight</Label>
							<Input
								id="flight"
								value={flight}
								onChange={(e) => setFlight(e.target.value)}
								placeholder="A"
								className="w-20"
							/>
						</div>
						<div className="flex h-9 items-center gap-2">
							<Checkbox
								id="isSenior"
								checked={isSenior}
								onCheckedChange={(v) => setIsSenior(v === true)}
							/>
							<Label htmlFor="isSenior">Senior</Label>
						</div>
						<Button
							type="submit"
							variant="secondary"
							disabled={busy || !division.trim() || !flight.trim()}
						>
							<Plus className="mr-1 h-4 w-4" />
							Add
						</Button>
					</form>

					{!settings ? (
						<EmptyState message="Loading..." />
					) : settings.options.length === 0 ? (
						<EmptyState
							message={`No divisions or flights for ${year} yet. Add them above or copy last year's.`}
						/>
					) : (
						<ul className="divide-y divide-gray-100">
							{settings.options.map((o, i) => (
								<li key={o.id} className="flex items-center justify-between gap-2 py-2">
									<span className="font-medium">{optionLabel(o)}</span>
									<div className="flex items-center gap-1">
										<label className="mr-3 flex items-center gap-2 text-sm text-gray-600">
											<Checkbox
												checked={o.isSenior}
												disabled={busy}
												onCheckedChange={(v) => act(setSignupOptionSeniorAction(o.id, v === true))}
											/>
											Senior
										</label>
										<Button
											variant="ghost"
											size="icon"
											aria-label={`Move ${optionLabel(o)} up`}
											disabled={busy || i === 0}
											onClick={() => act(moveSignupOptionAction(o.id, -1))}
										>
											<ArrowUp className="h-4 w-4" />
										</Button>
										<Button
											variant="ghost"
											size="icon"
											aria-label={`Move ${optionLabel(o)} down`}
											disabled={busy || i === settings.options.length - 1}
											onClick={() => act(moveSignupOptionAction(o.id, 1))}
										>
											<ArrowDown className="h-4 w-4" />
										</Button>
										<Button
											variant="ghost"
											size="icon"
											aria-label={`Remove ${optionLabel(o)}`}
											disabled={busy}
											onClick={() =>
												act(deleteSignupOptionAction(o.id), `${optionLabel(o)} removed`)
											}
										>
											<Trash2 className="h-4 w-4 text-red-500" />
										</Button>
									</div>
								</li>
							))}
						</ul>
					)}

					<div className="border-t pt-4">
						<Button
							variant="secondaryoutline"
							disabled={busy}
							onClick={() =>
								act(copySignupOptionsAction(year - 1, year)).then(
									(ok) => ok && toast.success(`Copied ${year - 1}'s divisions and flights`),
								)
							}
						>
							<Copy className="mr-1 h-4 w-4" />
							Copy from {year - 1}
						</Button>
					</div>
				</CardContent>
			</Card>
		</div>
	)
}
