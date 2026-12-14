export * from "./constants"
export * from "./models"
export * from "./media"
export * from "./match-play-signup"

export interface ActionResult<T = void> {
	success: boolean
	error?: string
	data?: T
}
