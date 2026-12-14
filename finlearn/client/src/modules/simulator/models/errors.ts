import { isApiError } from "../../../api"

// Simulation error messages from the server are already user-facing (BR-25/BR-29),
// so they are shown as-is; anything else falls back to a generic message.
export function simulationErrorMessage(error: unknown, fallback: string) {
  if (isApiError(error) && typeof error.data.message === "string") {
    return error.data.message
  }
  return fallback
}
