import { formatSignupDate } from "@mpga/types"
import { Card, CardDescription, CardHeader, CardTitle, H1 } from "@mpga/ui"
import Link from "next/link"

import { getSignupClubs, getSignupOptions, getSignupSeason } from "@/lib/queries/match-play-signup"

import { SignupForm } from "./signup-form"

export const dynamic = "force-dynamic"

export const metadata = {
	title: "Match Play Sign Up | MPGA",
	description: "Sign up your club's teams for MPGA match play.",
}

function Notice({ title, children }: { title: string; children: React.ReactNode }) {
	return (
		<Card>
			<CardHeader>
				<CardTitle className="font-heading text-xl">{title}</CardTitle>
				<CardDescription>{children}</CardDescription>
			</CardHeader>
		</Card>
	)
}

export default async function MatchPlaySignupPage() {
	const season = await getSignupSeason()
	const open = season?.status === "open"
	const [options, clubs] = open
		? await Promise.all([getSignupOptions(season.window.year), getSignupClubs()])
		: [[], []]

	return (
		<main className="mx-auto max-w-2xl px-4 py-8">
			<H1 className="mb-2">{season ? `${season.window.year} ` : ""}Match Play Sign Up</H1>

			{!season && (
				<Notice title="Sign-up isn't open">
					Check back soon, or see the{" "}
					<Link href="/match-play" className="underline">
						match play overview
					</Link>
					.
				</Notice>
			)}
			{season?.status === "upcoming" && (
				<Notice title={`Sign-up opens ${formatSignupDate(season.window.opensOn)}`}>
					Come back then to sign up your club&apos;s teams for {season.window.year} match play.
				</Notice>
			)}
			{season?.status === "closed" && (
				<Notice title="Sign-up is closed">
					Sign-up for {season.window.year} closed on {formatSignupDate(season.window.closesOn)}.
					Please{" "}
					<Link href="/contact-us" className="underline">
						contact us
					</Link>{" "}
					if your club still needs to enter a team.
				</Notice>
			)}
			{open && options.length === 0 && (
				<Notice title="Sign-up isn't ready yet">Please check back shortly.</Notice>
			)}
			{open && options.length > 0 && (
				<SignupForm
					year={season.window.year}
					closesOn={season.window.closesOn}
					siteKey={process.env.TURNSTILE_SITE_KEY ?? ""}
					clubs={clubs}
					options={options}
				/>
			)}
		</main>
	)
}
