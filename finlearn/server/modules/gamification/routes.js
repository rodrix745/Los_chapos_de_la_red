import express from 'express'
import { requireAuth } from '../../middleware/auth.js'
import { getGamificationStatus, listUserBadges } from './controllers/gamification.js'

export const gamificationRouter = express.Router()

gamificationRouter.get('/users/me/gamification', requireAuth, getGamificationStatus)
gamificationRouter.get('/users/me/badges', requireAuth, listUserBadges)
