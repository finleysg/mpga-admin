import FormData from "form-data"
import Mailgun from "mailgun.js"
import nodemailer from "nodemailer"

/**
 * Creates an email transporter based on environment configuration.
 * Uses Mailgun HTTP API in production (when MAILGUN_API_KEY is set),
 * otherwise falls back to local SMTP (Mailpit for development).
 */
function createTransporter() {
	if (process.env.MAILGUN_API_KEY && process.env.MAILGUN_DOMAIN) {
		const domain = process.env.MAILGUN_DOMAIN
		const client = new Mailgun(FormData).client({
			username: "api",
			key: process.env.MAILGUN_API_KEY,
		})
		return {
			sendMail: (message: {
				from: string
				to: string | string[]
				subject: string
				text: string
				html: string
				replyTo?: string
			}) =>
				client.messages.create(domain, {
					from: message.from,
					to: message.to,
					subject: message.subject,
					text: message.text,
					html: message.html,
					...(message.replyTo ? { "h:Reply-To": message.replyTo } : {}),
				}),
		}
	}

	// Development / testing SMTP (Mailpit, Mailtrap, etc.)
	const authConfig =
		process.env.MAIL_USER && process.env.MAIL_PASS
			? { auth: { user: process.env.MAIL_USER, pass: process.env.MAIL_PASS } }
			: {}
	return nodemailer.createTransport({
		host: process.env.MAIL_HOST ?? "localhost",
		port: parseInt(process.env.MAIL_PORT ?? "1025", 10),
		secure: false,
		...authConfig,
		connectionTimeout: 5000,
		greetingTimeout: 5000,
		socketTimeout: 10000,
	})
}

const transporter = createTransporter()

function escapeHtml(s: string): string {
	return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
}

/**
 * Wraps email body HTML with consistent branding: MPGA logo, sans-serif font, padding.
 */
function emailLayout(body: string): string {
	const publicUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:4000"
	const logoUrl = `${publicUrl.replace(/\/$/, "")}/images/mpga-logo.png`
	return `
		<div style="font-family: Arial, Helvetica, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
			<div style="margin-bottom: 24px;">
				<img src="${logoUrl}" alt="MPGA" style="max-width: 200px; height: auto;" />
			</div>
			${body}
		</div>
	`
}

/**
 * Sends a one-time sign-in code to the user's email. Used for both club-contact
 * and match-play-captain flows — a single 6-digit code works equally well for both.
 */
export async function sendSignInOtpEmail(email: string, otp: string): Promise<void> {
	await transporter.sendMail({
		from: process.env.MAIL_FROM ?? "noreply@mpga.net",
		to: email,
		subject: "MPGA Sign-In Code",
		text: `Your MPGA sign-in code is: ${otp}\n\nEnter this code on the sign-in page to continue.\n\nThis code expires in 10 minutes.`,
		html: emailLayout(`
			<h1 style="font-size: 22px; color: #333;">Your MPGA Sign-In Code</h1>
			<p>Enter the code below on the sign-in page to continue.</p>
			<p style="font-size: 28px; font-weight: bold; letter-spacing: 4px; padding: 16px 24px; background-color: #f5f5f5; display: inline-block; border-radius: 4px; font-family: 'Courier New', monospace;">${escapeHtml(otp)}</p>
			<p style="font-size: 13px; color: #999;"><em>This code expires in 10 minutes. If you didn't request it, you can safely ignore this email.</em></p>
		`),
	})
}

/**
 * Sends a single-use link for setting a new admin-site password.
 */
export async function sendPasswordResetEmail(email: string, resetLink: string): Promise<void> {
	await transporter.sendMail({
		from: process.env.MAIL_FROM ?? "noreply@mpga.net",
		to: email,
		subject: "Reset your MPGA Admin password",
		text: `A password reset was requested for your MPGA Admin account.\n\nOpen the link below to choose a new password:\n${resetLink}\n\nThis link expires in 24 hours and can only be used once. If you weren't expecting it, you can ignore this email and your password won't change.`,
		html: emailLayout(`
			<h1 style="font-size: 22px; color: #333;">Reset your password</h1>
			<p>A password reset was requested for your MPGA Admin account.</p>
			<p><a href="${resetLink}" style="display: inline-block; padding: 10px 20px; background-color: #2563eb; color: #fff; text-decoration: none; border-radius: 4px;">Choose a new password</a></p>
			<p style="font-size: 13px; color: #666;">Or copy this link: ${resetLink}</p>
			<p style="font-size: 13px; color: #999;"><em>This link expires in 24 hours and can only be used once. If you weren't expecting it, you can ignore this email and your password won't change.</em></p>
		`),
	})
}

/**
 * Sends a dues payment confirmation email to all club contacts.
 */
export async function sendDuesPaymentEmail(
	to: string[],
	clubName: string,
	year: number,
): Promise<void> {
	await transporter.sendMail({
		from: process.env.MAIL_FROM ?? "noreply@mpga.net",
		to: to.join(", "),
		subject: `MPGA Dues Payment Confirmation — ${clubName}`,
		text: `This is a confirmation that ${year} MPGA membership dues have been paid for ${clubName}.\n\nThank you for your continued membership in the Minnesota Public Golf Association.`,
		html: emailLayout(`
			<h1 style="font-size: 22px; color: #333;">Dues Payment Confirmation</h1>
			<p>This is a confirmation that <strong>${year}</strong> MPGA membership dues have been paid for <strong>${escapeHtml(clubName)}</strong>.</p>
			<p>Thank you for your continued membership in the Minnesota Public Golf Association.</p>
		`),
	})
}

/**
 * Sends a notification email when a contact form submission is received.
 */
export async function sendContactNotificationEmail(
	name: string,
	email: string,
	phone: string,
	messageText: string,
	course?: string,
): Promise<void> {
	const to = process.env.CONTACT_EMAIL
	if (!to) {
		console.warn("CONTACT_EMAIL not configured — skipping contact notification email")
		return
	}

	const courseLine = course ? `Golf Course: ${escapeHtml(course)}` : ""

	await transporter.sendMail({
		from: process.env.MAIL_FROM ?? "noreply@mpga.net",
		to,
		replyTo: email,
		subject: `MPGA Contact Form: ${name}`,
		text: [
			`Name: ${name}`,
			`Email: ${email}`,
			phone ? `Phone: ${phone}` : "",
			course ? `Golf Course: ${course}` : "",
			"",
			messageText,
		]
			.filter(Boolean)
			.join("\n"),
		html: emailLayout(`
			<h1 style="font-size: 22px; color: #333;">Contact Form Submission</h1>
			<p><strong>Name:</strong> ${escapeHtml(name)}</p>
			<p><strong>Email:</strong> ${escapeHtml(email)}</p>
			${phone ? `<p><strong>Phone:</strong> ${escapeHtml(phone)}</p>` : ""}
			${courseLine ? `<p><strong>${courseLine}</strong></p>` : ""}
			<hr style="border: none; border-top: 1px solid #ddd; margin: 16px 0;" />
			<p>${escapeHtml(messageText).replace(/\n/g, "<br />")}</p>
		`),
	})
}

/**
 * Sends captain contact information for a match play group to the requesting captain.
 */
export async function sendCaptainContactsEmail(
	to: string,
	groupName: string,
	year: number,
	captains: Array<{
		firstName: string
		lastName: string
		email: string | null
		primaryPhone: string | null
		alternatePhone: string | null
		clubName: string
	}>,
): Promise<void> {
	const captainRows = captains
		.map((c) => {
			const phones = [c.primaryPhone, c.alternatePhone].filter(Boolean).join(" / ")
			return `
				<tr>
					<td style="padding: 8px; border-bottom: 1px solid #eee;">${escapeHtml(c.clubName)}</td>
					<td style="padding: 8px; border-bottom: 1px solid #eee;">${escapeHtml(c.firstName)} ${escapeHtml(c.lastName)}</td>
					<td style="padding: 8px; border-bottom: 1px solid #eee;">${c.email ? escapeHtml(c.email) : ""}</td>
					<td style="padding: 8px; border-bottom: 1px solid #eee;">${phones ? escapeHtml(phones) : ""}</td>
				</tr>
			`
		})
		.join("")

	const captainText = captains
		.map((c) => {
			const phones = [c.primaryPhone, c.alternatePhone].filter(Boolean).join(" / ")
			return `${c.clubName}: ${c.firstName} ${c.lastName} | ${c.email ?? "N/A"} | ${phones || "N/A"}`
		})
		.join("\n")

	await transporter.sendMail({
		from: process.env.MAIL_FROM ?? "noreply@mpga.net",
		to,
		subject: `MPGA ${year} Match Play Captain Contacts — ${groupName}`,
		text: `Here are the captain contacts for ${groupName} (${year}):\n\n${captainText}`,
		html: emailLayout(`
			<h1 style="font-size: 22px; color: #333;">${year} Match Play Captain Contacts</h1>
			<p>Here are the captain contacts for <strong>${escapeHtml(groupName)}</strong>:</p>
			<table style="width: 100%; border-collapse: collapse; margin-top: 16px;">
				<thead>
					<tr style="background-color: #f5f5f5;">
						<th style="padding: 8px; text-align: left;">Club</th>
						<th style="padding: 8px; text-align: left;">Captain</th>
						<th style="padding: 8px; text-align: left;">Email</th>
						<th style="padding: 8px; text-align: left;">Phone</th>
					</tr>
				</thead>
				<tbody>${captainRows}</tbody>
			</table>
		`),
	})
}

/**
 * Sends a notification to the MPGA match play committee when a captain
 * attaches notes to a result. Recipients are configured via MATCH_PLAY_EMAIL
 * (comma-separated for multiple addresses).
 */
export async function sendCaptainNoteEmail(args: {
	resultId: number
	captainEmail: string
	homeClubName: string
	awayClubName: string
	matchDate: string
	homeTeamScore: string
	awayTeamScore: string
	groupName: string
	notes: string
}): Promise<void> {
	const to = (process.env.MATCH_PLAY_EMAIL ?? "secretary@mpga.net")
		.split(",")
		.map((addr) => addr.trim())
		.filter(Boolean)
	if (to.length === 0) return
	const adminUrl = process.env.NEXT_PUBLIC_ADMIN_URL ?? "http://localhost:4100"
	const editLink = `${adminUrl}/match-play/results/${args.resultId}`

	const subject = `MPGA Match Play Note — ${args.homeClubName} vs ${args.awayClubName}`
	const textLines = [
		`A match play captain has added notes to a result.`,
		``,
		`Group: ${args.groupName}`,
		`Match: ${args.homeClubName} (home) vs ${args.awayClubName} (away)`,
		`Date: ${args.matchDate}`,
		`Score: ${args.homeTeamScore} - ${args.awayTeamScore}`,
		`Entered by: ${args.captainEmail}`,
		``,
		`Notes:`,
		args.notes,
		``,
		`View in admin: ${editLink}`,
	]

	await transporter.sendMail({
		from: process.env.MAIL_FROM ?? "noreply@mpga.net",
		to,
		replyTo: args.captainEmail,
		subject,
		text: textLines.join("\n"),
		html: emailLayout(`
			<h1 style="font-size: 22px; color: #333;">Match Play Note</h1>
			<p>A match play captain has added notes to a result.</p>
			<table style="border-collapse: collapse; margin-top: 12px;">
				<tr><td style="padding: 4px 12px 4px 0;"><strong>Group</strong></td><td style="padding: 4px 0;">${escapeHtml(args.groupName)}</td></tr>
				<tr><td style="padding: 4px 12px 4px 0;"><strong>Match</strong></td><td style="padding: 4px 0;">${escapeHtml(args.homeClubName)} (home) vs ${escapeHtml(args.awayClubName)} (away)</td></tr>
				<tr><td style="padding: 4px 12px 4px 0;"><strong>Date</strong></td><td style="padding: 4px 0;">${escapeHtml(args.matchDate)}</td></tr>
				<tr><td style="padding: 4px 12px 4px 0;"><strong>Score</strong></td><td style="padding: 4px 0;">${escapeHtml(args.homeTeamScore)} &ndash; ${escapeHtml(args.awayTeamScore)}</td></tr>
				<tr><td style="padding: 4px 12px 4px 0;"><strong>Captain</strong></td><td style="padding: 4px 0;">${escapeHtml(args.captainEmail)}</td></tr>
			</table>
			<h2 style="font-size: 16px; color: #333; margin-top: 20px;">Notes</h2>
			<p style="white-space: pre-wrap;">${escapeHtml(args.notes)}</p>
			<p style="margin-top: 20px;"><a href="${editLink}" style="display: inline-block; padding: 10px 20px; background-color: #2563eb; color: #fff; text-decoration: none; border-radius: 4px;">View in admin</a></p>
		`),
	})
}

/**
 * Sends an invitation email to the specified address with an accept link.
 */
export async function sendInvitationEmail(
	email: string,
	token: string,
	role: string = "admin",
): Promise<void> {
	const appUrl = process.env.NEXT_PUBLIC_ADMIN_URL ?? "http://localhost:4100"
	const acceptLink = `${appUrl}/accept-invitation/${token}`
	const invitedTo =
		role === "board" ? "the MPGA board document library" : "the MPGA Administration site"

	await transporter.sendMail({
		from: process.env.MAIL_FROM ?? "noreply@mpga.net",
		to: email,
		subject: "You've been invited to MPGA Admin",
		text: `You've been invited to join ${invitedTo}.\n\nClick the link below to create your account:\n${acceptLink}\n\nThis invitation expires in 7 days.`,
		html: emailLayout(`
			<p>You've been invited to join ${invitedTo}.</p>
			<p><a href="${acceptLink}" style="display: inline-block; padding: 10px 20px; background-color: #2563eb; color: #fff; text-decoration: none; border-radius: 4px;">Click here to create your account</a></p>
			<p style="font-size: 13px; color: #666;">Or copy this link: ${acceptLink}</p>
			<p style="font-size: 13px; color: #999;"><em>This invitation expires in 7 days.</em></p>
		`),
	})
}

export interface SignupEmailEntry {
	division: string
	flight: string
	captainName: string
	possibleDuplicate: boolean
}

function signupEntryLines(entries: SignupEmailEntry[]) {
	return entries.map(
		(e) =>
			`${e.division} ${e.flight}, captain ${e.captainName}${e.possibleDuplicate ? " (possible duplicate)" : ""}`,
	)
}

/**
 * Tells the match play committee about a new public sign-up, with a link to review it.
 */
export async function sendSignupNotificationEmail(args: {
	year: number
	clubName: string
	submitterName: string
	submitterEmail: string
	entries: SignupEmailEntry[]
}): Promise<void> {
	const to = (process.env.MATCH_PLAY_EMAIL ?? "secretary@mpga.net")
		.split(",")
		.map((addr) => addr.trim())
		.filter(Boolean)
	if (to.length === 0) return
	const adminUrl = process.env.NEXT_PUBLIC_ADMIN_URL ?? "http://localhost:4100"
	const reviewLink = `${adminUrl}/match-play/signups?year=${args.year}`
	const lines = signupEntryLines(args.entries)
	await transporter.sendMail({
		from: process.env.MAIL_FROM ?? "noreply@mpga.net",
		to: to.join(", "),
		replyTo: args.submitterEmail,
		subject: `${args.year} Match Play Sign-Up: ${args.clubName}`,
		text: [
			`${args.submitterName} (${args.submitterEmail}) signed up ${args.clubName} for ${args.year} match play:`,
			"",
			...lines.map((l) => `- ${l}`),
			"",
			`Review sign-ups: ${reviewLink}`,
		].join("\n"),
		html: emailLayout(`
			<h1 style="font-size: 22px; color: #333;">${args.year} Match Play Sign-Up</h1>
			<p><strong>${escapeHtml(args.submitterName)}</strong> (${escapeHtml(args.submitterEmail)}) signed up <strong>${escapeHtml(args.clubName)}</strong>:</p>
			<ul>${lines.map((l) => `<li>${escapeHtml(l)}</li>`).join("")}</ul>
			<p><a href="${reviewLink}" style="display: inline-block; padding: 10px 20px; background-color: #2563eb; color: #fff; text-decoration: none; border-radius: 4px;">Review sign-ups</a></p>
		`),
	})
}

/**
 * Confirms to the person who submitted the public form what was received.
 */
export async function sendSignupConfirmationEmail(args: {
	to: string
	year: number
	clubName: string
	submitterName: string
	entries: SignupEmailEntry[]
}): Promise<void> {
	const lines = args.entries.map((e) => `${e.division} ${e.flight}, captain ${e.captainName}`)
	const replyTo = (process.env.MATCH_PLAY_EMAIL ?? "secretary@mpga.net").split(",")[0]?.trim()
	await transporter.sendMail({
		from: process.env.MAIL_FROM ?? "noreply@mpga.net",
		to: args.to,
		...(replyTo ? { replyTo } : {}),
		subject: `We received your ${args.year} match play sign-up`,
		text: [
			`Hi ${args.submitterName},`,
			"",
			`Thanks for signing up ${args.clubName} for ${args.year} MPGA match play. We received:`,
			"",
			...lines.map((l) => `- ${l}`),
			"",
			"The match play committee will review sign-ups and confirm teams and groups after entries close. Reply to this email if anything needs to change.",
		].join("\n"),
		html: emailLayout(`
			<h1 style="font-size: 22px; color: #333;">We received your sign-up</h1>
			<p>Hi ${escapeHtml(args.submitterName)},</p>
			<p>Thanks for signing up <strong>${escapeHtml(args.clubName)}</strong> for ${args.year} MPGA match play. We received:</p>
			<ul>${lines.map((l) => `<li>${escapeHtml(l)}</li>`).join("")}</ul>
			<p>The match play committee will review sign-ups and confirm teams and groups after entries close. Reply to this email if anything needs to change.</p>
		`),
	})
}
