// Gamification views: shape API responses. No queries, no business rules.
export function gamificationStatusView(stats) {
  return {
    total_xp: stats.totalXp,
    current_level: stats.currentLevel,
    xp_to_next_level: stats.xpToNextLevel,
    current_streak_days: stats.currentStreakDays,
    longest_streak_days: stats.longestStreakDays,
  }
}

export function badgesView(stats) {
  return stats.catalog.map((badge) => {
    const unlockedAt = stats.unlockedMap.get(badge.id) ?? null
    return {
      id: badge.id,
      code: badge.code,
      name: badge.name,
      unlocked: unlockedAt !== null,
      unlocked_at: unlockedAt ? unlockedAt.toISOString() : null,
    }
  })
}
