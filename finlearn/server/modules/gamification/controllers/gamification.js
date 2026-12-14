import { evaluateUserActivityAndBadges } from '../models/gamification.js'
import { gamificationStatusView, badgesView } from '../views/gamification.js'

// GET /api/v1/users/me/gamification (BR-13)
export async function getGamificationStatus(req, res) {
  const stats = await evaluateUserActivityAndBadges(req.user.id)
  return res.status(200).json(gamificationStatusView(stats))
}

// GET /api/v1/users/me/badges (BR-12)
export async function listUserBadges(req, res) {
  const stats = await evaluateUserActivityAndBadges(req.user.id)
  return res.status(200).json(badgesView(stats))
}
