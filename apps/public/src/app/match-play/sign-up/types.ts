import type { SignupDuplicateMatch } from "@mpga/types"

export interface SignupFormInput {
	year: number
	clubId: number
	submitterName: string
	submitterEmail: string
	submitterPhone: string
	/** Each team's captain: a club contact picked from the list, or someone not listed. */
	entries: (
		| { optionId: number; captainContactId: number }
		| { optionId: number; captainName: string; captainEmail: string; captainPhone: string }
	)[]
	notes: string
	website: string
	turnstileToken: string
	confirmDuplicates: boolean
}

export type SignupFormResult =
	| { status: "sent" }
	| { status: "confirm"; matches: SignupDuplicateMatch[] }
	| { status: "error"; error: string }
