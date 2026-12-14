import express from 'express'
import { requireAuth, requireRole } from '../../middleware/auth.js'
import {
  listLearningPaths,
  listModuleLessons,
  getLessonDetail,
  completeLesson,
  getLessonQuiz,
  submitQuizAttempt,
  getUserProgressSummary,
  checkQuizAnswer,
  getNextLesson,
} from './handlers.js'
import {
  createAdminLesson,
  updateAdminLesson,
  publishAdminLesson,
} from './admin-handlers.js'

export const learningRouter = express.Router()

learningRouter.get('/learning-paths', requireAuth, listLearningPaths)
learningRouter.get('/modules/:moduleId/lessons', requireAuth, listModuleLessons)
learningRouter.get('/lessons/:lessonId', requireAuth, getLessonDetail)
learningRouter.post('/lessons/:lessonId/complete', requireAuth, completeLesson)
learningRouter.get('/lessons/:lessonId/quiz', requireAuth, getLessonQuiz)
learningRouter.post('/quizzes/:quizId/attempts', requireAuth, submitQuizAttempt)
learningRouter.post('/quizzes/:quizId/questions/:questionId/check', requireAuth, checkQuizAnswer)
learningRouter.get('/users/me/progress', requireAuth, getUserProgressSummary)
learningRouter.get('/users/me/next-lesson', requireAuth, getNextLesson)

learningRouter.post('/admin/lessons', requireAuth, requireRole('admin'), createAdminLesson)
learningRouter.put('/admin/lessons/:id', requireAuth, requireRole('admin'), updateAdminLesson)
learningRouter.patch('/admin/lessons/:id/publish', requireAuth, requireRole('admin'), publishAdminLesson)
