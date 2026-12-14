import { isApiError } from "../../../api"

// Profile and password error messages from the server are user-facing
// (BR-03/BR-05), so they are shown as-is; anything else falls back.
export function serverErrorMessage(error: unknown, fallback: string) {
  if (isApiError(error)) {
    if (typeof error.data.message === "string") return error.data.message
    const firstField = Object.values(error.data.errors ?? {})[0]
    if (typeof firstField === "string") return firstField
  }
  return fallback
}
