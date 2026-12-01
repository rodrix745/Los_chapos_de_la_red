import { z } from 'zod'
import { and, asc, desc, eq, inArray } from 'drizzle-orm'
import { db } from '../../settings/db.js'
import { ApiError } from '../../middleware/errors.js'
import { fieldErrors } from '../users/field-errors.js'
import {
  learningPaths,
  learningModules,
  lessons,
  userLessonProgress,
  quizzes,
  quizQuestions,
  quizOptions,
  quizAttempts,
} from './schema.js'

const PUBLISHED = 'PUBLISHED'

function parsePositiveInt(raw, label) {
  if (!/^\d+$/.test(String(raw)) || Number(raw) <= 0) {
    throw new ApiError(400, `Invalid ${label}`)
  }
  return Number(raw)
}

async function getPublishedLessonOrThrow(lessonId) {
  const [row] = await db
    .select({
      id: lessons.id,
      moduleId: lessons.moduleId,
      title: lessons.title,
      contentMarkdown: lessons.contentMarkdown,
      estimatedMinutes: lessons.estimatedMinutes,
      prerequisiteLessonId: lessons.prerequisiteLessonId,
    })
    .from(lessons)
    .innerJoin(learningModules, eq(lessons.moduleId, learningModules.id))
    .innerJoin(learningPaths, eq(learningModules.learningPathId, learningPaths.id))
    .where(
      and(
        eq(lessons.id, lessonId),
        eq(lessons.status, PUBLISHED),
        eq(learningModules.status, PUBLISHED),
        eq(learningPaths.status, PUBLISHED),
      ),
    )

  if (!row) {
    throw new ApiError(404, 'Lesson not found')
  }
  return row
}

async function ensurePrerequisiteCompleted(userId, prerequisiteLessonId) {
  if (!prerequisiteLessonId) return

  const [completed] = await db
    .select({ id: userLessonProgress.id })
    .from(userLessonProgress)
    .where(
      and(
        eq(userLessonProgress.userId, userId),
        eq(userLessonProgress.lessonId, prerequisiteLessonId),
      ),
    )

  if (!completed) {
    throw new ApiError(409, 'Prerequisite lesson must be completed first')
  }
}

// GET /api/v1/learning-paths (BR-15)
export async function listLearningPaths(req, res) {
  const paths = await db
    .select({
      id: learningPaths.id,
      title: learningPaths.title,
      description: learningPaths.description,
    })
    .from(learningPaths)
    .where(eq(learningPaths.status, PUBLISHED))
    .orderBy(asc(learningPaths.orderIndex), asc(learningPaths.id))

  if (paths.length === 0) {
    return res.status(200).json([])
  }

  const pathIds = paths.map((p) => p.id)
  const publishedModules = await db
    .select({
      id: learningModules.id,
      learningPathId: learningModules.learningPathId,
      title: learningModules.title,
      order_index: learningModules.orderIndex,
    })
    .from(learningModules)
    .where(
      and(
        inArray(learningModules.learningPathId, pathIds),
        eq(learningModules.status, PUBLISHED),
      ),
    )
    .orderBy(asc(learningModules.orderIndex), asc(learningModules.id))

  const modulesByPath = new Map()
  for (const mod of publishedModules) {
    const list = modulesByPath.get(mod.learningPathId) ?? []
    list.push({ id: mod.id, title: mod.title, order_index: mod.order_index })
    modulesByPath.set(mod.learningPathId, list)
  }

  const response = paths.map((path) => ({
    ...path,
    modules: modulesByPath.get(path.id) ?? [],
  }))

  return res.status(200).json(response)
}

// GET /api/v1/modules/:moduleId/lessons (BR-09, BR-15)
export async function listModuleLessons(req, res) {
  const moduleId = parsePositiveInt(req.params.moduleId, 'moduleId')

  const [mod] = await db
    .select({ id: learningModules.id })
    .from(learningModules)
    .innerJoin(learningPaths, eq(learningModules.learningPathId, learningPaths.id))
    .where(
      and(
        eq(learningModules.id, moduleId),
        eq(learningModules.status, PUBLISHED),
        eq(learningPaths.status, PUBLISHED),
      ),
    )

  if (!mod) {
    throw new ApiError(404, 'Module not found')
  }

  const publishedLessons = await db
    .select({
      id: lessons.id,
      title: lessons.title,
      prerequisite_lesson_id: lessons.prerequisiteLessonId,
    })
    .from(lessons)
    .where(and(eq(lessons.moduleId, moduleId), eq(lessons.status, PUBLISHED)))
    .orderBy(asc(lessons.orderIndex), asc(lessons.id))

  const progressRows = await db
    .select({ lessonId: userLessonProgress.lessonId })
    .from(userLessonProgress)
    .where(eq(userLessonProgress.userId, req.user.id))

  const completedSet = new Set(progressRows.map((r) => r.lessonId))

  const response = publishedLessons.map((lesson) => ({
    id: lesson.id,
    title: lesson.title,
    prerequisite_lesson_id: lesson.prerequisite_lesson_id,
    is_locked:
      lesson.prerequisite_lesson_id !== null && !completedSet.has(lesson.prerequisite_lesson_id),
    is_completed: completedSet.has(lesson.id),
  }))

  return res.status(200).json(response)
}

// GET /api/v1/lessons/:lessonId (BR-09, BR-15)
export async function getLessonDetail(req, res) {
  const lessonId = parsePositiveInt(req.params.lessonId, 'lessonId')
  const lesson = await getPublishedLessonOrThrow(lessonId)
  await ensurePrerequisiteCompleted(req.user.id, lesson.prerequisiteLessonId)

  const [quiz] = await db
    .select({ id: quizzes.id })
    .from(quizzes)
    .where(eq(quizzes.lessonId, lessonId))

  return res.status(200).json({
    id: lesson.id,
    title: lesson.title,
    content_markdown: lesson.contentMarkdown,
    estimated_minutes: lesson.estimatedMinutes,
    has_quiz: Boolean(quiz),
  })
}

// POST /api/v1/lessons/:lessonId/complete (BR-09, BR-15)
export async function completeLesson(req, res) {
  const lessonId = parsePositiveInt(req.params.lessonId, 'lessonId')
  const lesson = await getPublishedLessonOrThrow(lessonId)
  await ensurePrerequisiteCompleted(req.user.id, lesson.prerequisiteLessonId)

  await db
    .insert(userLessonProgress)
    .values({ userId: req.user.id, lessonId })
    .onConflictDoNothing()

  const [progress] = await db
    .select({ completedAt: userLessonProgress.completedAt })
    .from(userLessonProgress)
    .where(
      and(
        eq(userLessonProgress.userId, req.user.id),
        eq(userLessonProgress.lessonId, lessonId),
      ),
    )

  return res.status(200).json({
    lesson_id: lessonId,
    completed: true,
    completed_at: progress.completedAt.toISOString(),
  })
}

// GET /api/v1/lessons/:lessonId/quiz (BR-15)
export async function getLessonQuiz(req, res) {
  const lessonId = parsePositiveInt(req.params.lessonId, 'lessonId')
  const lesson = await getPublishedLessonOrThrow(lessonId)
  await ensurePrerequisiteCompleted(req.user.id, lesson.prerequisiteLessonId)

  const [quiz] = await db
    .select({ id: quizzes.id, lessonId: quizzes.lessonId })
    .from(quizzes)
    .where(eq(quizzes.lessonId, lessonId))

  if (!quiz) {
    throw new ApiError(404, 'Quiz not found for this lesson')
  }

  const questions = await db
    .select({ id: quizQuestions.id, prompt: quizQuestions.prompt })
    .from(quizQuestions)
    .where(eq(quizQuestions.quizId, quiz.id))
    .orderBy(asc(quizQuestions.orderIndex), asc(quizQuestions.id))

  const questionIds = questions.map((q) => q.id)
  const options =
    questionIds.length > 0
      ? await db
          .select({
            id: quizOptions.id,
            questionId: quizOptions.questionId,
            text: quizOptions.text,
          })
          .from(quizOptions)
          .where(inArray(quizOptions.questionId, questionIds))
          .orderBy(asc(quizOptions.id))
      : []

  const optionsByQuestion = new Map()
  for (const opt of options) {
    const list = optionsByQuestion.get(opt.questionId) ?? []
    list.push({ id: opt.id, text: opt.text })
    optionsByQuestion.set(opt.questionId, list)
  }

  return res.status(200).json({
    id: quiz.id,
    lesson_id: quiz.lessonId,
    questions: questions.map((q) => ({
      id: q.id,
      prompt: q.prompt,
      options: optionsByQuestion.get(q.id) ?? [],
    })),
  })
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

  const [quiz] = await db
    .select({
      id: quizzes.id,
      lessonId: quizzes.lessonId,
      passingScore: quizzes.passingScore,
      prerequisiteLessonId: lessons.prerequisiteLessonId,
    })
    .from(quizzes)
    .innerJoin(lessons, eq(quizzes.lessonId, lessons.id))
    .innerJoin(learningModules, eq(lessons.moduleId, learningModules.id))
    .innerJoin(learningPaths, eq(learningModules.learningPathId, learningPaths.id))
    .where(
      and(
        eq(quizzes.id, quizId),
        eq(lessons.status, PUBLISHED),
        eq(learningModules.status, PUBLISHED),
        eq(learningPaths.status, PUBLISHED),
      ),
    )

  if (!quiz) {
    throw new ApiError(404, 'Quiz not found')
  }

  await ensurePrerequisiteCompleted(req.user.id, quiz.prerequisiteLessonId)

  const questions = await db
    .select({
      id: quizQuestions.id,
      explanation: quizQuestions.explanation,
    })
    .from(quizQuestions)
    .where(eq(quizQuestions.quizId, quizId))
    .orderBy(asc(quizQuestions.orderIndex), asc(quizQuestions.id))

  const questionIds = questions.map((q) => q.id)
  const allOptions =
    questionIds.length > 0
      ? await db
          .select({
            id: quizOptions.id,
            questionId: quizOptions.questionId,
            isCorrect: quizOptions.isCorrect,
          })
          .from(quizOptions)
          .where(inArray(quizOptions.questionId, questionIds))
      : []

  const answerMap = new Map()
  for (const ans of parsed.data.answers) {
    if (answerMap.has(ans.question_id)) {
      throw new ApiError(422, 'Duplicate answers for the same question are not allowed')
    }
    answerMap.set(ans.question_id, ans.selected_option_id)
  }

  if (answerMap.size !== questions.length) {
    throw new ApiError(422, 'All quiz questions must be answered')
  }

  let correctCount = 0
  const feedback = questions.map((question) => {
    const selectedOptionId = answerMap.get(question.id)
    if (!selectedOptionId) {
      throw new ApiError(422, `Missing answer for question ${question.id}`)
    }

    const questionOpts = allOptions.filter((o) => o.questionId === question.id)
    const selectedOpt = questionOpts.find((o) => o.id === selectedOptionId)
    if (!selectedOpt) {
      throw new ApiError(422, `Option ${selectedOptionId} does not belong to question ${question.id}`)
    }

    const correctOpt = questionOpts.find((o) => o.isCorrect)
    const isCorrect = Boolean(selectedOpt.isCorrect)
    if (isCorrect) correctCount += 1

    return {
      question_id: question.id,
      is_correct: isCorrect,
      correct_option_id: correctOpt ? correctOpt.id : null,
      explanation: question.explanation,
    }
  })

  const scorePercentage =
    questions.length === 0 ? 0 : Math.round((correctCount / questions.length) * 10000) / 100
  const passed = scorePercentage >= quiz.passingScore

  const [attempt] = await db
    .insert(quizAttempts)
    .values({
      userId: req.user.id,
      quizId,
      scorePercentage,
      passed,
    })
    .returning({
      id: quizAttempts.id,
      completedAt: quizAttempts.completedAt,
    })

  return res.status(201).json({
    attempt_id: attempt.id,
    quiz_id: quizId,
    score_percentage: scorePercentage,
    passed,
    completed_at: attempt.completedAt.toISOString(),
    feedback,
  })
}

// GET /api/v1/users/me/progress (HU 3.8)
export async function getUserProgressSummary(req, res) {
  const publishedLessons = await db
    .select({ id: lessons.id })
    .from(lessons)
    .innerJoin(learningModules, eq(lessons.moduleId, learningModules.id))
    .innerJoin(learningPaths, eq(learningModules.learningPathId, learningPaths.id))
    .where(
      and(
        eq(lessons.status, PUBLISHED),
        eq(learningModules.status, PUBLISHED),
        eq(learningPaths.status, PUBLISHED),
      ),
    )

  const publishedLessonIds = new Set(publishedLessons.map((l) => l.id))
  const totalPublished = publishedLessonIds.size

  const userCompletions = await db
    .select({ lessonId: userLessonProgress.lessonId })
    .from(userLessonProgress)
    .where(eq(userLessonProgress.userId, req.user.id))

  const completedCount = userCompletions.filter((c) => publishedLessonIds.has(c.lessonId)).length
  const completionPercentage =
    totalPublished === 0 ? 0 : Math.round((completedCount / totalPublished) * 10000) / 100

  const recentAttempts = await db
    .select({
      quiz_id: quizAttempts.quizId,
      score_percentage: quizAttempts.scorePercentage,
      completedAt: quizAttempts.completedAt,
    })
    .from(quizAttempts)
    .where(eq(quizAttempts.userId, req.user.id))
    .orderBy(desc(quizAttempts.completedAt), desc(quizAttempts.id))
    .limit(10)

  return res.status(200).json({
    completed_lessons_count: completedCount,
    total_published_lessons: totalPublished,
    completion_percentage: completionPercentage,
    recent_quiz_attempts: recentAttempts.map((a) => ({
      quiz_id: a.quiz_id,
      score_percentage: a.score_percentage,
      completed_at: a.completedAt.toISOString(),
    })),
  })
}
