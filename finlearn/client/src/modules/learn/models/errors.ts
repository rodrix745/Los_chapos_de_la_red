import { isApiError } from "../../../api"

// Maps a failed request to a message the learner can act on.
export function loadErrorMessage(error: unknown, what: string) {
  if (isApiError(error)) {
    if (error.status === 404) return `We could not find ${what}.`
    if (error.status === 409) return `${what[0].toUpperCase()}${what.slice(1)} is locked. Complete the previous lesson first.`
  }
  return `We could not load ${what}. Refresh to try again.`
}
