import { H1 } from "@mpga/ui"

import { signupYearToManage } from "@/lib/match-play-signup/year"

import { SignupSettingsManager } from "./signup-settings-manager"

export const dynamic = "force-dynamic"

export default function SignupSettingsPage() {
	const year = signupYearToManage()
	return (
		<div className="mx-auto max-w-4xl">
			<H1 variant="secondary" className="mb-6">
				Match Play Sign-up Settings
			</H1>
			<SignupSettingsManager initialYear={year} />
		</div>
	)
}
