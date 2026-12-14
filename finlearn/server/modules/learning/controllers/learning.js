import { z } from 'zod'
import { fieldErrors } from '../../users/views/field-errors.js'
import {
  getPathsOverview,
  getModuleLessonsForUser,
  getLessonDetailForUser,
  completeLessonForUser,
  getLessonQuizForUser,
  findPublishedQuiz,
  assertPrerequisiteCompleted,
  submitQuizAttemptForUser,
  checkQuizAnswerForUser,
  getNextLessonForUser,
  getProgressSummaryForUser,
} from '../models/learning.js'
import {
  pathsView,
  moduleLessonsView,
  lessonDetailView,
  lessonCompletionView,
  quizView,
  attemptView,
  answerCheckView,
  nextLessonView,
  progressSummaryView,
} from '../views/learning.js'
import { ApiError } from '../../../middleware/errors.js'

function parsePositiveInt(raw, label) {
  if (!/^\d+$/.test(String(raw)) || Number(raw) <= 0) {
    throw new ApiError(400, `Invalid ${label}`)
  }
  return Number(raw)
}

// GET /api/v1/learning-paths (BR-15)
export async function listLearningPaths(req, res) {
  const paths = await getPathsOverview(req.user.id)
  return res.status(200).json(pathsView(paths))
}

// GET /api/v1/modules/:moduleId/lessons (BR-09, BR-15)
export async function listModuleLessons(req, res) {
  const moduleId = parsePositiveInt(req.params.moduleId, 'moduleId')

  const lessons = await getModuleLessonsForUser(moduleId, req.user.id)
  if (!lessons) {
    throw new ApiError(404, 'Module not found')
  }
  return res.status(200).json(moduleLessonsView(lessons))
}

// GET /api/v1/lessons/:lessonId (BR-09, BR-15)
export async function getLessonDetail(req, res) {
  const lessonId = parsePositiveInt(req.params.lessonId, 'lessonId')

  const detail = await getLessonDetailForUser(lessonId, req.user.id)
  if (!detail) {
    throw new ApiError(404, 'Lesson not found')
  }
  return res.status(200).json(lessonDetailView(detail))
}

// POST /api/v1/lessons/:lessonId/complete (BR-09, BR-15)
export async function completeLesson(req, res) {
  const lessonId = parsePositiveInt(req.params.lessonId, 'lessonId')

  const completion = await completeLessonForUser(lessonId, req.user.id)
  if (!completion) {
    throw new ApiError(404, 'Lesson not found')
  }
  return res.status(200).json(lessonCompletionView(lessonId, completion))
}

// GET /api/v1/lessons/:lessonId/quiz (BR-15)
export async function getLessonQuiz(req, res) {
  const lessonId = parsePositiveInt(req.params.lessonId, 'lessonId')

  const result = await getLessonQuizForUser(lessonId, req.user.id)
  if (!result) {
    throw new ApiError(404, 'Lesson not found')
  }
  return res.status(200).json(quizView(result.quiz, result.questions))
}

const attemptSchema = z.object({
  answers: z
    .array(
      z.object({
        question_id: z.number().int().positive(),
        selected_option_id: z.number().int().positive(),
      }),
    )
    .min(1),
})

// POST /api/v1/quizzes/:quizId/attempts (BR-10)
export async function submitQuizAttempt(req, res) {
  const quizId = parsePositiveInt(req.params.quizId, 'quizId')

  const parsed = attemptSchema.safeParse(req.body)
  if (!parsed.success) {
    return res.status(400).json({ errors: fieldErrors(parsed.error) })
  }

  const quiz = await findPublishedQuiz(quizId)
  if (!quiz) {
    throw new ApiError(404, 'Quiz not found')
  }
  await assertPrerequisiteCompleted(req.user.id, quiz.prerequisiteLessonId)

  const result = await submitQuizAttemptForUser(quiz, req.user.id, parsed.data.answers)
  return res.status(201).json(attemptView(quiz, result))
}

const checkAnswerSchema = z.object({
  selected_option_id: z.number().int().positive(),
})

// POST /api/v1/quizzes/:quizId/questions/:questionId/check (HU 3.2, BR-10)
export async function checkQuizAnswer(req, res) {
  const quizId = parsePositiveInt(req.params.quizId, 'quizId')
  const questionId = parsePositiveInt(req.params.questionId, 'questionId')

  const parsed = checkAnswerSchema.safeParse(req.body)
  if (!parsed.success) {
    return res.status(400).json({ errors: fieldErrors(parsed.error) })
  }

  const quiz = await findPublishedQuiz(quizId)
  if (!quiz) {
    throw new ApiError(404, 'Quiz not found')
  }
  await assertPrerequisiteCompleted(req.user.id, quiz.prerequisiteLessonId)

  const check = await checkQuizAnswerForUser(quiz, questionId, parsed.data.selected_option_id)
  return res.status(200).json(answerCheckView(check))
}

// GET /api/v1/users/me/next-lesson (HU 3.1)
export async function getNextLesson(req, res) {
  const nextLesson = await getNextLessonForUser(req.user.id)
  return res.status(200).json(nextLessonView(nextLesson))
}

// GET /api/v1/users/me/progress (HU 3.8)
export async function getUserProgressSummary(req, res) {
  const summary = await getProgressSummaryForUser(req.user.id)
  return res.status(200).json(progressSummaryView(summary))
}
