import { z } from "zod"

export const MAX_SIGNUP_ENTRIES = 10

const email = z
	.string()
	.trim()
	.email()
	.max(254)
	.transform((s) => s.toLowerCase())

const phone = z
	.string()
	.trim()
	.max(20)
	.refine((s) => s.replace(/\D/g, "").length >= 7, "Enter a phone number")

const digits = (s: string) => s.replace(/\D/g, "").length

/**
 * One team. The captain is either one of the club's contacts, picked from the list (then the
 * contact record supplies the details), or someone not listed, with name, email and phone.
 */
export const signupEntrySchema = z
	.object({
		optionId: z.number().int().positive(),
		captainContactId: z.number().int().positive().optional(),
		captainName: z.string().trim().max(100).default(""),
		captainEmail: z
			.string()
			.trim()
			.max(254)
			.default("")
			.transform((s) => s.toLowerCase()),
		captainPhone: z.string().trim().max(20).default(""),
	})
	.superRefine((entry, ctx) => {
		if (entry.captainContactId) return
		if (!entry.captainName)
			ctx.addIssue({ code: "custom", path: ["captainName"], message: "Enter the captain's name" })
		if (!z.string().email().safeParse(entry.captainEmail).success)
			ctx.addIssue({ code: "custom", path: ["captainEmail"], message: "Enter the captain's email" })
		if (digits(entry.captainPhone) < 7)
			ctx.addIssue({ code: "custom", path: ["captainPhone"], message: "Enter the captain's phone" })
	})

export const signupSchema = z.object({
	year: z.number().int().min(2000).max(2100),
	clubId: z.number().int().positive(),
	submitterName: z.string().trim().min(1).max(100),
	submitterEmail: email,
	submitterPhone: phone,
	entries: z.array(signupEntrySchema).min(1).max(MAX_SIGNUP_ENTRIES),
	notes: z.string().trim().max(2000).default(""),
	/** Honeypot: hidden from people, so anything here means a bot. */
	website: z.string().max(200).default(""),
	turnstileToken: z.string().min(1).max(2048),
	/** The submitter saw the possible-duplicate warning and chose to continue. */
	confirmDuplicates: z.boolean().default(false),
})

export type SignupSubmission = z.infer<typeof signupSchema>
