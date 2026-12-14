import { api } from "../../../api"

export type Profile = { id: number; email: string; nickname: string; role: string }

export function profileService(signal?: AbortSignal) {
  return api<Profile>("/users/me", { signal })
}
