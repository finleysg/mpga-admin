"use client"

import {
	formatSignupDate,
	optionLabel,
	type SignupClub,
	type SignupDuplicateMatch,
	type SignupOption,
} from "@mpga/types"
import {
	Button,
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
	Checkbox,
	Combobox,
	Field,
	FieldDescription,
	FieldError,
	FieldGroup,
	FieldLabel,
	FieldLegend,
	FieldSet,
	Input,
	Select,
	SelectContent,
	SelectGroup,
	SelectItem,
	SelectLabel,
	SelectTrigger,
	SelectValue,
	Textarea,
} from "@mpga/ui"
import { useMemo, useState } from "react"

import { Turnstile } from "@/components/turnstile"

import { submitSignup } from "./actions"

const MAX_TEAMS = 10

/** A team's captain: "" until chosen, NOT_LISTED to type their details, or a club contact's id. */
const NOT_LISTED = "not-listed"

interface TeamRow {
	key: number
	optionId: string
	captain: string
	captainName: string
	captainEmail: string
	captainPhone: string
}

let nextKey = 1
const emptyTeam = (): TeamRow => ({
	key: nextKey++,
	optionId: "",
	captain: "",
	captainName: "",
	captainEmail: "",
	captainPhone: "",
})

export function SignupForm({
	year,
	closesOn,
	siteKey,
	clubs,
	options,
}: {
	year: number
	closesOn: string
	siteKey: string
	clubs: SignupClub[]
	options: SignupOption[]
}) {
	const [clubId, setClubId] = useState("")
	const [submitterName, setSubmitterName] = useState("")
	const [submitterEmail, setSubmitterEmail] = useState("")
	const [submitterPhone, setSubmitterPhone] = useState("")
	const [teams, setTeams] = useState<TeamRow[]>(() => [emptyTeam()])
	const [notes, setNotes] = useState("")
	const [website, setWebsite] = useState("")
	const [turnstileToken, setTurnstileToken] = useState("")
	const [attempt, setAttempt] = useState(0)
	const [matches, setMatches] = useState<SignupDuplicateMatch[] | null>(null)
	const [confirmed, setConfirmed] = useState(false)
	const [error, setError] = useState("")
	const [loading, setLoading] = useState(false)
	const [sent, setSent] = useState(false)

	const clubOptions = useMemo(
		() => clubs.map((c) => ({ value: String(c.id), label: c.name })),
		[clubs],
	)
	const members = useMemo(
		() => clubs.find((c) => String(c.id) === clubId)?.members ?? [],
		[clubs, clubId],
	)
	const memberName = (id: string) => members.find((m) => String(m.id) === id)?.name ?? ""
	const divisions = useMemo(() => {
		const map = new Map<string, SignupOption[]>()
		for (const o of options) map.set(o.division, [...(map.get(o.division) ?? []), o])
		return [...map.entries()]
	}, [options])
	const optionById = useMemo(() => new Map(options.map((o) => [String(o.id), o])), [options])
	const repeated = useMemo(() => {
		const counts = new Map<string, number>()
		for (const t of teams) if (t.optionId) counts.set(t.optionId, (counts.get(t.optionId) ?? 0) + 1)
		return counts
	}, [teams])

	function updateTeam(key: number, patch: Partial<TeamRow>) {
		setTeams((list) => list.map((t) => (t.key === key ? { ...t, ...patch } : t)))
		// Changing what's being asked for means the duplicate answer no longer applies.
		if ("optionId" in patch) {
			setMatches(null)
			setConfirmed(false)
		}
	}

	const ready =
		!!clubId &&
		teams.every((t) => t.optionId && t.captain) &&
		!!turnstileToken &&
		!!siteKey &&
		(!matches || confirmed)

	async function handleSubmit(e: React.FormEvent) {
		e.preventDefault()
		if (loading || !ready) return
		setError("")
		setLoading(true)
		try {
			const result = await submitSignup({
				year,
				clubId: Number(clubId),
				submitterName,
				submitterEmail,
				submitterPhone,
				entries: teams.map((t) =>
					t.captain === NOT_LISTED
						? {
								optionId: Number(t.optionId),
								captainName: t.captainName,
								captainEmail: t.captainEmail,
								captainPhone: t.captainPhone,
							}
						: { optionId: Number(t.optionId), captainContactId: Number(t.captain) },
				),
				notes,
				website,
				turnstileToken,
				confirmDuplicates: !!matches && confirmed,
			})
			if (result.status === "sent") {
				setSent(true)
				window.scrollTo({ top: 0, behavior: "smooth" })
			} else if (result.status === "confirm") {
				setMatches(result.matches)
				setConfirmed(false)
			} else {
				setError(result.error)
			}
		} catch {
			setError("An unexpected error occurred. Please try again.")
		} finally {
			setLoading(false)
			// Tokens are single-use: get a fresh one for any further attempt.
			setTurnstileToken("")
			setAttempt((value) => value + 1)
		}
	}

	if (sent) {
		const clubName = clubs.find((c) => String(c.id) === clubId)?.name
		return (
			<Card>
				<CardHeader>
					<CardTitle className="font-heading text-xl">Thanks, you&apos;re signed up!</CardTitle>
					<CardDescription>
						We received {clubName}&apos;s {year} match play sign-up and emailed a copy to{" "}
						{submitterEmail}.
					</CardDescription>
				</CardHeader>
				<CardContent className="space-y-3">
					<ul className="list-disc space-y-1 pl-5">
						{teams.map((t) => {
							const option = optionById.get(t.optionId)
							return (
								<li key={t.key}>
									{option ? optionLabel(option) : ""}, captain{" "}
									{t.captain === NOT_LISTED ? t.captainName : memberName(t.captain)}
								</li>
							)
						})}
					</ul>
					<p className="text-sm text-gray-600">
						The match play committee will confirm teams and groups after sign-up closes on{" "}
						{formatSignupDate(closesOn)}.
					</p>
				</CardContent>
			</Card>
		)
	}

	return (
		<form onSubmit={handleSubmit} className="space-y-6">
			<p className="text-sm text-gray-600">
				Sign up each team your club wants to enter. Sign-up closes at 11:59 pm on{" "}
				{formatSignupDate(closesOn)}. The match play committee confirms teams and groups after
				sign-up closes.
			</p>
			{error && <FieldError role="alert">{error}</FieldError>}
			{!siteKey && (
				<FieldError role="alert">
					Sign-up is temporarily unavailable. Please try again later.
				</FieldError>
			)}
			<div hidden aria-hidden="true">
				<label htmlFor="website">Leave this field empty</label>
				<input
					id="website"
					name="website"
					tabIndex={-1}
					autoComplete="off"
					value={website}
					onChange={(e) => setWebsite(e.target.value)}
				/>
			</div>

			<Card>
				<CardHeader>
					<CardTitle className="font-heading text-lg">Your club and contact details</CardTitle>
				</CardHeader>
				<CardContent>
					<FieldGroup className="gap-4">
						<Field>
							<FieldLabel htmlFor="club">Club</FieldLabel>
							<Combobox
								id="club"
								options={clubOptions}
								value={clubId}
								onValueChange={(v) => {
									setClubId(v)
									setMatches(null)
									setConfirmed(false)
									// Another club has other members: pick captains again (typed details stay).
									const hasMembers = !!clubs.find((c) => String(c.id) === v)?.members.length
									setTeams((list) =>
										list.map((t) => ({
											...t,
											captain: t.captain === NOT_LISTED || !hasMembers ? NOT_LISTED : "",
										})),
									)
								}}
								placeholder="Choose your club"
								searchPlaceholder="Search clubs..."
								emptyMessage="No club by that name."
							/>
						</Field>
						<Field>
							<FieldLabel htmlFor="submitterName">Your name</FieldLabel>
							<Input
								id="submitterName"
								autoComplete="name"
								maxLength={100}
								value={submitterName}
								onChange={(e) => setSubmitterName(e.target.value)}
								required
							/>
						</Field>
						<div className="grid gap-4 sm:grid-cols-2">
							<Field>
								<FieldLabel htmlFor="submitterEmail">Your email</FieldLabel>
								<Input
									id="submitterEmail"
									type="email"
									autoComplete="email"
									maxLength={254}
									value={submitterEmail}
									onChange={(e) => setSubmitterEmail(e.target.value)}
									required
								/>
							</Field>
							<Field>
								<FieldLabel htmlFor="submitterPhone">Your phone</FieldLabel>
								<Input
									id="submitterPhone"
									type="tel"
									autoComplete="tel"
									maxLength={20}
									value={submitterPhone}
									onChange={(e) => setSubmitterPhone(e.target.value)}
									required
								/>
							</Field>
						</div>
					</FieldGroup>
				</CardContent>
			</Card>

			{teams.map((team, index) => {
				const repeats = team.optionId && (repeated.get(team.optionId) ?? 0) > 1
				return (
					<Card key={team.key}>
						<CardContent className="pt-6">
							<FieldSet>
								<div className="flex items-center justify-between gap-2">
									<FieldLegend className="font-heading text-lg font-semibold">
										Team {index + 1}
									</FieldLegend>
									{teams.length > 1 && (
										<Button
											type="button"
											variant="ghost"
											size="sm"
											onClick={() => setTeams((list) => list.filter((t) => t.key !== team.key))}
										>
											Remove
										</Button>
									)}
								</div>
								<FieldGroup className="gap-4">
									<Field>
										<FieldLabel htmlFor={`option-${team.key}`}>Division and flight</FieldLabel>
										<Select
											value={team.optionId}
											onValueChange={(v) => updateTeam(team.key, { optionId: v })}
										>
											<SelectTrigger id={`option-${team.key}`}>
												<SelectValue placeholder="Choose a division and flight" />
											</SelectTrigger>
											<SelectContent>
												{divisions.map(([division, list]) => (
													<SelectGroup key={division}>
														<SelectLabel>{division}</SelectLabel>
														{list.map((o) => (
															<SelectItem key={o.id} value={String(o.id)}>
																{optionLabel(o)}
															</SelectItem>
														))}
													</SelectGroup>
												))}
											</SelectContent>
										</Select>
										{repeats && (
											<FieldDescription>
												You&apos;ve listed this more than once. That&apos;s fine if your club is
												entering more than one team in it.
											</FieldDescription>
										)}
									</Field>
									<Field>
										<FieldLabel htmlFor={`captain-${team.key}`}>Captain</FieldLabel>
										<Select
											value={team.captain}
											onValueChange={(v) => updateTeam(team.key, { captain: v })}
											disabled={!clubId}
										>
											<SelectTrigger id={`captain-${team.key}`}>
												<SelectValue
													placeholder={clubId ? "Choose the captain" : "Choose your club first"}
												/>
											</SelectTrigger>
											<SelectContent>
												{members.length > 0 && (
													<SelectGroup>
														<SelectLabel>Club members</SelectLabel>
														{members.map((m) => (
															<SelectItem key={m.id} value={String(m.id)}>
																{m.name}
															</SelectItem>
														))}
													</SelectGroup>
												)}
												<SelectGroup>
													{members.length > 0 && <SelectLabel>Not in the list?</SelectLabel>}
													<SelectItem value={NOT_LISTED}>Someone not listed</SelectItem>
												</SelectGroup>
											</SelectContent>
										</Select>
										{clubId && members.length === 0 && (
											<FieldDescription>
												We don&apos;t have contacts on file for this club yet. Enter the
												captain&apos;s details below.
											</FieldDescription>
										)}
									</Field>
									{team.captain === NOT_LISTED && (
										<>
											<Field>
												<FieldLabel htmlFor={`captainName-${team.key}`}>
													Captain&apos;s name
												</FieldLabel>
												<Input
													id={`captainName-${team.key}`}
													maxLength={100}
													value={team.captainName}
													onChange={(e) => updateTeam(team.key, { captainName: e.target.value })}
													required
												/>
											</Field>
											<div className="grid gap-4 sm:grid-cols-2">
												<Field>
													<FieldLabel htmlFor={`captainEmail-${team.key}`}>
														Captain&apos;s email
													</FieldLabel>
													<Input
														id={`captainEmail-${team.key}`}
														type="email"
														maxLength={254}
														value={team.captainEmail}
														onChange={(e) => updateTeam(team.key, { captainEmail: e.target.value })}
														required
													/>
												</Field>
												<Field>
													<FieldLabel htmlFor={`captainPhone-${team.key}`}>
														Captain&apos;s phone
													</FieldLabel>
													<Input
														id={`captainPhone-${team.key}`}
														type="tel"
														maxLength={20}
														value={team.captainPhone}
														onChange={(e) => updateTeam(team.key, { captainPhone: e.target.value })}
														required
													/>
												</Field>
											</div>
										</>
									)}
								</FieldGroup>
							</FieldSet>
						</CardContent>
					</Card>
				)
			})}

			{teams.length < MAX_TEAMS && (
				<Button
					type="button"
					variant="outline"
					className="w-full"
					onClick={() =>
						setTeams((list) => [
							...list,
							{ ...emptyTeam(), captain: clubId && members.length === 0 ? NOT_LISTED : "" },
						])
					}
				>
					Add another team
				</Button>
			)}

			<Card>
				<CardContent className="pt-6">
					<FieldGroup className="gap-4">
						<Field>
							<FieldLabel htmlFor="notes">Notes for the committee (optional)</FieldLabel>
							<Textarea
								id="notes"
								rows={3}
								maxLength={2000}
								value={notes}
								onChange={(e) => setNotes(e.target.value)}
							/>
						</Field>

						{matches && (
							<div
								role="alert"
								className="rounded-md border border-yellow-300 bg-yellow-50 p-4 text-sm"
							>
								<p className="font-medium">Your club already has a sign-up for:</p>
								<ul className="my-2 list-disc pl-5">
									{matches.map((m) => (
										<li key={`${m.division}-${m.flight}-${m.submittedOn}`}>
											{m.division} {m.flight} (sent {formatSignupDate(m.submittedOn)})
										</li>
									))}
								</ul>
								<p className="mb-3">
									If someone at your club already signed up these teams, you don&apos;t need to send
									them again.
								</p>
								<label className="flex items-start gap-2">
									<Checkbox
										checked={confirmed}
										onCheckedChange={(v) => setConfirmed(v === true)}
										className="mt-0.5"
									/>
									<span>Yes, these are additional teams. Send my sign-up.</span>
								</label>
							</div>
						)}

						{siteKey && (
							<Turnstile
								siteKey={siteKey}
								action="match-play-signup"
								attempt={attempt}
								onToken={setTurnstileToken}
							/>
						)}
						<Button type="submit" className="w-full" disabled={loading || !ready}>
							{loading ? "Sending..." : `Sign up for ${year} match play`}
						</Button>
					</FieldGroup>
				</CardContent>
			</Card>
		</form>
	)
}
