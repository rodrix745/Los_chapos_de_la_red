import { asc, eq } from 'drizzle-orm'
import { db } from '../../settings/db.js'
import { userLessonProgress, quizAttempts } from '../learning/schema.js'
import { budgets } from '../budgets/schema.js'
import { badges, userBadges } from './schema.js'

const XP_PER_LEVEL = 200
export const XP_PER_LESSON = 50
export const XP_PER_PASSED_QUIZ = 40
const XP_PER_BUDGET = 60
const MS_PER_DAY = 24 * 60 * 60 * 1000

const DEFAULT_BADGES = [
  {
    code: 'FIRST_LESSON',
    name: 'Primera Lección',
    description: 'Completa tu primera microlección financiera.',
    xpReward: 25,
  },
  {
    code: 'FIRST_QUIZ',
    name: 'Primer Quiz Aprobado',
    description: 'Aprueba tu primer cuestionario de evaluación.',
    xpReward: 25,
  },
  {
    code: 'FIRST_BUDGET',
    name: 'Primer Presupuesto',
    description: 'Crea tu primer plan de presupuesto mensual en COP.',
    xpReward: 50,
  },
  {
    code: 'CONSISTENT_LEARNER',
    name: 'Racha de 3 Días',
    description: 'Mantén actividad financiera durante 3 días consecutivos.',
    xpReward: 50,
  },
]

function toUtcDayKey(date) {
  return date.toISOString().slice(0, 10)
}

function parseUtcDayMs(dayKey) {
  return Date.parse(`${dayKey}T00:00:00.000Z`)
}

function computeStreaks(timestamps, now = new Date()) {
  if (timestamps.length === 0) {
    return { currentStreakDays: 0, longestStreakDays: 0 }
  }

  const uniqueDays = [...new Set(timestamps.map(toUtcDayKey))].sort()
  let longest = 1
  let running = 1

  for (let i = 1; i < uniqueDays.length; i += 1) {
    const diffDays = Math.round(
      (parseUtcDayMs(uniqueDays[i]) - parseUtcDayMs(uniqueDays[i - 1])) / MS_PER_DAY,
    )
    if (diffDays === 1) {
      running += 1
      if (running > longest) longest = running
    } else {
      running = 1
    }
  }

  const todayKey = toUtcDayKey(now)
  const yesterdayKey = toUtcDayKey(new Date(now.getTime() - MS_PER_DAY))
  const lastDay = uniqueDays[uniqueDays.length - 1]

  if (lastDay !== todayKey && lastDay !== yesterdayKey) {
    return { currentStreakDays: 0, longestStreakDays: longest }
  }

  let current = 1
  for (let i = uniqueDays.length - 1; i > 0; i -= 1) {
    const diffDays = Math.round(
      (parseUtcDayMs(uniqueDays[i]) - parseUtcDayMs(uniqueDays[i - 1])) / MS_PER_DAY,
    )
    if (diffDays === 1) {
      current += 1
    } else {
      break
    }
  }

  return { currentStreakDays: current, longestStreakDays: longest }
}

async function ensureDefaultBadges() {
  await db.insert(badges).values(DEFAULT_BADGES).onConflictDoNothing()
}

async function evaluateUserActivityAndBadges(userId) {
  await ensureDefaultBadges()

  const [lessonsRows, attemptRows, budgetRows] = await Promise.all([
    db
      .select({ completedAt: userLessonProgress.completedAt })
      .from(userLessonProgress)
      .where(eq(userLessonProgress.userId, userId)),
    db
      .select({
        quizId: quizAttempts.quizId,
        passed: quizAttempts.passed,
        completedAt: quizAttempts.completedAt,
      })
      .from(quizAttempts)
      .where(eq(quizAttempts.userId, userId)),
    db
      .select({ createdAt: budgets.createdAt })
      .from(budgets)
      .where(eq(budgets.userId, userId)),
  ])

  const passedAttempts = attemptRows.filter((a) => a.passed)
  const distinctPassedQuizzes = new Set(passedAttempts.map((a) => a.quizId))

  const allTimestamps = [
    ...lessonsRows.map((r) => r.completedAt),
    ...attemptRows.map((r) => r.completedAt),
    ...budgetRows.map((r) => r.createdAt),
  ]
  const { currentStreakDays, longestStreakDays } = computeStreaks(allTimestamps)

  const catalog = await db.select().from(badges).orderBy(asc(badges.id))
  const badgeByCode = new Map(catalog.map((b) => [b.code, b]))

  const earliestDate = (dates) =>
    dates.length > 0
      ? new Date(Math.min(...dates.map((d) => d.getTime())))
      : new Date()

  const earnedCandidates = []
  if (lessonsRows.length >= 1 && badgeByCode.has('FIRST_LESSON')) {
    earnedCandidates.push({
      badgeId: badgeByCode.get('FIRST_LESSON').id,
      unlockedAt: earliestDate(lessonsRows.map((r) => r.completedAt)),
    })
  }
  if (distinctPassedQuizzes.size >= 1 && badgeByCode.has('FIRST_QUIZ')) {
    earnedCandidates.push({
      badgeId: badgeByCode.get('FIRST_QUIZ').id,
      unlockedAt: earliestDate(passedAttempts.map((r) => r.completedAt)),
    })
  }
  if (budgetRows.length >= 1 && badgeByCode.has('FIRST_BUDGET')) {
    earnedCandidates.push({
      badgeId: badgeByCode.get('FIRST_BUDGET').id,
      unlockedAt: earliestDate(budgetRows.map((r) => r.createdAt)),
    })
  }
  if (longestStreakDays >= 3 && badgeByCode.has('CONSISTENT_LEARNER')) {
    earnedCandidates.push({
      badgeId: badgeByCode.get('CONSISTENT_LEARNER').id,
      unlockedAt: new Date(),
    })
  }

  if (earnedCandidates.length > 0) {
    await db
      .insert(userBadges)
      .values(
        earnedCandidates.map((item) => ({
          userId,
          badgeId: item.badgeId,
          unlockedAt: item.unlockedAt,
        })),
      )
      .onConflictDoNothing()
  }

  const unlockedRows = await db
    .select({
      badgeId: userBadges.badgeId,
      unlockedAt: userBadges.unlockedAt,
    })
    .from(userBadges)
    .where(eq(userBadges.userId, userId))

  const unlockedMap = new Map(unlockedRows.map((u) => [u.badgeId, u.unlockedAt]))
  const badgeXp = catalog
    .filter((b) => unlockedMap.has(b.id))
    .reduce((acc, b) => acc + b.xpReward, 0)

  const totalXp =
    lessonsRows.length * XP_PER_LESSON +
    distinctPassedQuizzes.size * XP_PER_PASSED_QUIZ +
    budgetRows.length * XP_PER_BUDGET +
    badgeXp

  const currentLevel = Math.floor(totalXp / XP_PER_LEVEL) + 1
  const xpToNextLevel = currentLevel * XP_PER_LEVEL - totalXp

  return {
    totalXp,
    currentLevel,
    xpToNextLevel,
    currentStreakDays,
    longestStreakDays,
    catalog,
    unlockedMap,
  }
}

// GET /api/v1/users/me/gamification (BR-13)
export async function getGamificationStatus(req, res) {
  const stats = await evaluateUserActivityAndBadges(req.user.id)

  return res.status(200).json({
    total_xp: stats.totalXp,
    current_level: stats.currentLevel,
    xp_to_next_level: stats.xpToNextLevel,
    current_streak_days: stats.currentStreakDays,
    longest_streak_days: stats.longestStreakDays,
  })
}

// GET /api/v1/users/me/badges (BR-12)
export async function listUserBadges(req, res) {
  const stats = await evaluateUserActivityAndBadges(req.user.id)

  const items = stats.catalog.map((badge) => {
    const unlockedAt = stats.unlockedMap.get(badge.id) ?? null
    return {
      id: badge.id,
      code: badge.code,
      name: badge.name,
      unlocked: unlockedAt !== null,
      unlocked_at: unlockedAt ? unlockedAt.toISOString() : null,
    }
  })

  return res.status(200).json(items)
}
