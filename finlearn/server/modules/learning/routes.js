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
} from './controllers/learning.js'
import {
  createAdminLessonController,
  updateAdminLessonController,
  publishAdminLessonController,
} from './controllers/admin.js'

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

learningRouter.post('/admin/lessons', requireAuth, requireRole('admin'), createAdminLessonController)
learningRouter.put('/admin/lessons/:id', requireAuth, requireRole('admin'), updateAdminLessonController)
learningRouter.patch('/admin/lessons/:id/publish', requireAuth, requireRole('admin'), publishAdminLessonController)
