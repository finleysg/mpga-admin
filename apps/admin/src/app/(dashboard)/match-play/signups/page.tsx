import { H1 } from "@mpga/ui"
import Link from "next/link"

import { signupYearToManage } from "@/lib/match-play-signup/year"

import { SignupsManager } from "./signups-manager"

export const dynamic = "force-dynamic"

export default function SignupsPage() {
	const year = signupYearToManage()
	return (
		<div className="mx-auto max-w-6xl">
			<div className="mb-6 flex flex-wrap items-center justify-between gap-3">
				<H1 variant="secondary">Match Play Sign-ups</H1>
				<Link href="/match-play/signup-settings" className="text-sm text-secondary-600 underline">
					Sign-up dates and divisions
				</Link>
			</div>
			<SignupsManager defaultYear={year} />
		</div>
	)
}
