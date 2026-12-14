import { api } from "../../../api"

export type GamificationStatus = {
  total_xp: number
  current_level: number
  xp_to_next_level: number
  current_streak_days: number
  longest_streak_days: number
}

export function gamificationService(signal?: AbortSignal) {
  return api<GamificationStatus>("/users/me/gamification", { signal })
}
