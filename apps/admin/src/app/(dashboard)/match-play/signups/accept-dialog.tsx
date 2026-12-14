"use client"

import {
	Badge,
	Button,
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
	Input,
	Label,
	toast,
} from "@mpga/ui"
import { useEffect, useState } from "react"

import { splitFullName } from "@/lib/contact-matching"
import type { CaptainSuggestion, SignupEntryRow } from "@/lib/match-play-signup/review"

import { acceptEntryAction, suggestCaptainContactsAction } from "./actions"

type Choice = { kind: "existing"; contactId: number } | { kind: "create" }

/** Accept a sign-up entry: link its captain to an existing contact, or create one. */
export function AcceptDialog({
	entry,
	onClose,
	onAccepted,
}: {
	entry: SignupEntryRow | null
	onClose: () => void
	onAccepted: () => void
}) {
	const [suggestions, setSuggestions] = useState<CaptainSuggestion[] | null>(null)
	const [choice, setChoice] = useState<Choice>({ kind: "create" })
	const [firstName, setFirstName] = useState("")
	const [lastName, setLastName] = useState("")
	const [saving, setSaving] = useState(false)

	useEffect(() => {
		if (!entry) return
		const name = splitFullName(entry.captainName)
		setFirstName(name.firstName)
		setLastName(name.lastName)
		setSuggestions(null)
		suggestCaptainContactsAction(entry.id).then((result) => {
			const found = result.success && result.data ? result.data : []
			setSuggestions(found)
			const best = found.find((s) => s.strong)
			setChoice(best ? { kind: "existing", contactId: best.contactId } : { kind: "create" })
		})
	}, [entry])

	async function accept() {
		if (!entry) return
		setSaving(true)
		try {
			const result = await acceptEntryAction(
				entry.id,
				choice.kind === "existing"
					? { contactId: choice.contactId }
					: { create: { firstName, lastName } },
			)
			if (!result.success) {
				toast.error(result.error ?? "Failed to accept the entry")
				return
			}
			toast.success(`${entry.clubName} ${entry.division} ${entry.flight} accepted`)
			onAccepted()
		} finally {
			setSaving(false)
		}
	}

	return (
		<Dialog open={!!entry} onOpenChange={(open) => !open && onClose()}>
			<DialogContent className="sm:max-w-lg">
				<DialogHeader>
					<DialogTitle className="font-heading text-secondary-500">
						Accept {entry?.clubName} {entry?.division} {entry?.flight}
					</DialogTitle>
					<DialogDescription>
						Choose the contact who will captain this team. Captain on the form: {entry?.captainName}
						, {entry?.captainEmail}, {entry?.captainPhone}.
					</DialogDescription>
				</DialogHeader>

				<div className="space-y-2" role="radiogroup" aria-label="Captain contact">
					{suggestions === null && (
						<p className="text-sm text-gray-500">Looking for matching contacts…</p>
					)}
					{suggestions?.map((s) => (
						<label
							key={s.contactId}
							className="flex cursor-pointer items-start gap-3 rounded-md border p-3 hover:bg-gray-50"
						>
							<input
								type="radio"
								name="captain"
								className="mt-1"
								checked={choice.kind === "existing" && choice.contactId === s.contactId}
								onChange={() => setChoice({ kind: "existing", contactId: s.contactId })}
							/>
							<span className="min-w-0 flex-1 text-sm">
								<span className="font-medium">{s.name}</span>{" "}
								<Badge variant={s.strong ? "success" : "secondary"}>{s.reason}</Badge>
								<span className="block truncate text-gray-600">
									{[s.email, s.phone].filter(Boolean).join(" · ") || "No email or phone"}
								</span>
							</span>
						</label>
					))}
					<label className="flex cursor-pointer items-start gap-3 rounded-md border p-3 hover:bg-gray-50">
						<input
							type="radio"
							name="captain"
							className="mt-1"
							checked={choice.kind === "create"}
							onChange={() => setChoice({ kind: "create" })}
						/>
						<span className="flex-1 text-sm">
							<span className="font-medium">Create a new contact</span>
							{choice.kind === "create" && (
								<span className="mt-2 grid grid-cols-2 gap-2">
									<span className="space-y-1">
										<Label htmlFor="captainFirst">First name</Label>
										<Input
											id="captainFirst"
											value={firstName}
											onChange={(e) => setFirstName(e.target.value)}
										/>
									</span>
									<span className="space-y-1">
										<Label htmlFor="captainLast">Last name</Label>
										<Input
											id="captainLast"
											value={lastName}
											onChange={(e) => setLastName(e.target.value)}
										/>
									</span>
								</span>
							)}
						</span>
					</label>
				</div>

				<DialogFooter>
					<Button variant="ghost" onClick={onClose}>
						Cancel
					</Button>
					<Button
						variant="secondary"
						disabled={
							saving ||
							suggestions === null ||
							(choice.kind === "create" && (!firstName.trim() || !lastName.trim()))
						}
						onClick={accept}
					>
						Accept
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	)
}
