import express from 'express'
import { requireAuth } from '../../middleware/auth.js'
import {
  listLearningPaths,
  listModuleLessons,
  getLessonDetail,
  completeLesson,
  getLessonQuiz,
  submitQuizAttempt,
  getUserProgressSummary,
} from './handlers.js'

export const learningRouter = express.Router()

learningRouter.get('/learning-paths', requireAuth, listLearningPaths)
learningRouter.get('/modules/:moduleId/lessons', requireAuth, listModuleLessons)
learningRouter.get('/lessons/:lessonId', requireAuth, getLessonDetail)
learningRouter.post('/lessons/:lessonId/complete', requireAuth, completeLesson)
learningRouter.get('/lessons/:lessonId/quiz', requireAuth, getLessonQuiz)
learningRouter.post('/quizzes/:quizId/attempts', requireAuth, submitQuizAttempt)
learningRouter.get('/users/me/progress', requireAuth, getUserProgressSummary)
