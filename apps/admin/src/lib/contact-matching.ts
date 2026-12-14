// Normalisation shared by contact de-duplication and match play sign-up captain matching.

export function normalizeEmail(email: string | null | undefined): string {
	return email?.trim().toLowerCase() ?? ""
}

export function phoneDigits(phone: string | null | undefined): string {
	return phone?.replace(/\D/g, "") ?? ""
}

export function normalizeName(name: string | null | undefined): string {
	return name?.trim().toLowerCase() ?? ""
}

/** True when two people share a first or last name (case-insensitive, blank never matches). */
export function sharesNamePart(
	a: { firstName: string; lastName: string },
	b: { firstName: string; lastName: string },
): boolean {
	const aFirst = normalizeName(a.firstName)
	const aLast = normalizeName(a.lastName)
	return (
		(aFirst !== "" && aFirst === normalizeName(b.firstName)) ||
		(aLast !== "" && aLast === normalizeName(b.lastName))
	)
}

/** "Pat  van der Berg" -> { firstName: "Pat", lastName: "van der Berg" } */
export function splitFullName(fullName: string): { firstName: string; lastName: string } {
	const parts = fullName.trim().split(/\s+/).filter(Boolean)
	if (parts.length <= 1) return { firstName: parts[0] ?? "", lastName: "" }
	return { firstName: parts[0]!, lastName: parts.slice(1).join(" ") }
}
