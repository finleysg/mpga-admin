import Link from "next/link"

import { Button } from "./ui/button"
import { H2 } from "./ui/heading"

export interface MatchPlaySignUpProps {
	year: number
	/** Last day to sign up, already formatted (e.g. "March 31, 2027"). */
	closes: string
	href?: string
}

/** Banner on the match play overview while sign-up is open. */
export function MatchPlaySignUp({
	year,
	closes,
	href = "/match-play/sign-up",
}: MatchPlaySignUpProps) {
	return (
		<div className="rounded-lg border border-primary-200 bg-primary-50 p-6">
			<H2 className="mb-3 text-xl">{year} Match Play Sign Up</H2>
			<p className="mb-4 text-gray-700">
				Sign-up for the {year} match play season is open. Enter one or more teams for your club.
			</p>
			<p className="mb-6 text-sm text-gray-600">Sign-up closes at 11:59 pm on {closes}.</p>
			<Button asChild>
				<Link href={href}>Sign Up for Match Play</Link>
			</Button>
		</div>
	)
}
