import { api } from "../../../api"

export type Badge = {
  id: number
  code: string
  name: string
  unlocked: boolean
  unlocked_at: string | null
}

export type UpdatedProfile = {
  id: number
  email: string
  nickname: string
}

export function listBadges(signal?: AbortSignal) {
  return api<Badge[]>("/users/me/badges", { signal })
}

export function updateNickname(nickname: string) {
  return api<UpdatedProfile>("/users/me", { method: "PATCH", body: { nickname } })
}

export function changePassword(currentPassword: string, newPassword: string) {
  return api<{ message: string }>("/users/me/password", {
    method: "PATCH",
    body: { current_password: currentPassword, new_password: newPassword },
  })
}
