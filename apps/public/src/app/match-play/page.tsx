import { formatSignupDate } from "@mpga/types"
import { ContentCard, MatchPlaySignUp } from "@mpga/ui"

import { getMatchPlayContent } from "@/lib/queries/content"
import { getSignupSeason } from "@/lib/queries/match-play-signup"

export const dynamic = "force-dynamic"

export default async function MatchPlayPage() {
	const [season, content] = await Promise.all([getSignupSeason(), getMatchPlayContent()])

	return (
		<div className="mx-auto max-w-6xl px-4 py-8">
			{season?.status === "open" && (
				<div className="mb-8">
					<MatchPlaySignUp
						year={season.window.year}
						closes={formatSignupDate(season.window.closesOn)}
					/>
				</div>
			)}
			{content && (
				<ContentCard
					heading="h1"
					title={content.title}
					content={content.content}
					className="mb-8"
				/>
			)}
		</div>
	)
}
