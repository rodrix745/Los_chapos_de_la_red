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
  userLessonStarts,
  quizzes,
  quizQuestions,
  quizOptions,
  quizAttempts,
} from './schema.js'
import { XP_PER_LESSON, XP_PER_PASSED_QUIZ } from '../gamification/handlers.js'

const PUBLISHED = 'PUBLISHED'

// HU 3.1: a lesson is completed, in progress (opened but not completed) or not started.
function lessonProgressStatus(lessonId, completedSet, startedSet) {
  if (completedSet.has(lessonId)) return 'COMPLETED'
  if (startedSet.has(lessonId)) return 'IN_PROGRESS'
  return 'NOT_STARTED'
}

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
      orderIndex: lessons.orderIndex,
      prerequisiteLessonId: lessons.prerequisiteLessonId,
      moduleTitle: learningModules.title,
      pathTitle: learningPaths.title,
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

async function getPublishedQuizOrThrow(quizId) {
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
  return quiz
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

  // Per-module lesson counts for the progress bars (HU 3.1).
  const moduleIds = publishedModules.map((m) => m.id)
  const moduleLessons =
    moduleIds.length > 0
      ? await db
          .select({ id: lessons.id, moduleId: lessons.moduleId })
          .from(lessons)
          .where(and(inArray(lessons.moduleId, moduleIds), eq(lessons.status, PUBLISHED)))
      : []
  const completedRows = await db
    .select({ lessonId: userLessonProgress.lessonId })
    .from(userLessonProgress)
    .where(eq(userLessonProgress.userId, req.user.id))
  const completedLessonIds = new Set(completedRows.map((r) => r.lessonId))
  const totalByModule = new Map()
  const completedByModule = new Map()
  for (const lesson of moduleLessons) {
    totalByModule.set(lesson.moduleId, (totalByModule.get(lesson.moduleId) ?? 0) + 1)
    if (completedLessonIds.has(lesson.id)) {
      completedByModule.set(lesson.moduleId, (completedByModule.get(lesson.moduleId) ?? 0) + 1)
    }
  }

  const modulesByPath = new Map()
  for (const mod of publishedModules) {
    const list = modulesByPath.get(mod.learningPathId) ?? []
    list.push({
      id: mod.id,
      title: mod.title,
      order_index: mod.order_index,
      lessons_total: totalByModule.get(mod.id) ?? 0,
      lessons_completed: completedByModule.get(mod.id) ?? 0,
    })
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
      estimated_minutes: lessons.estimatedMinutes,
      prerequisite_lesson_id: lessons.prerequisiteLessonId,
    })
    .from(lessons)
    .where(and(eq(lessons.moduleId, moduleId), eq(lessons.status, PUBLISHED)))
    .orderBy(asc(lessons.orderIndex), asc(lessons.id))

  const progressRows = await db
    .select({ lessonId: userLessonProgress.lessonId })
    .from(userLessonProgress)
    .where(eq(userLessonProgress.userId, req.user.id))
  const startedRows = await db
    .select({ lessonId: userLessonStarts.lessonId })
    .from(userLessonStarts)
    .where(eq(userLessonStarts.userId, req.user.id))

  const completedSet = new Set(progressRows.map((r) => r.lessonId))
  const startedSet = new Set(startedRows.map((r) => r.lessonId))

  const response = publishedLessons.map((lesson) => ({
    id: lesson.id,
    title: lesson.title,
    estimated_minutes: lesson.estimated_minutes,
    prerequisite_lesson_id: lesson.prerequisite_lesson_id,
    is_locked:
      lesson.prerequisite_lesson_id !== null && !completedSet.has(lesson.prerequisite_lesson_id),
    is_completed: completedSet.has(lesson.id),
    progress_status: lessonProgressStatus(lesson.id, completedSet, startedSet),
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

  const [completed] = await db
    .select({ id: userLessonProgress.id })
    .from(userLessonProgress)
    .where(
      and(eq(userLessonProgress.userId, req.user.id), eq(userLessonProgress.lessonId, lessonId)),
    )

  // RF-07: opening a lesson registers it as started. Idempotent, so it is safe on a GET.
  if (!completed) {
    await db
      .insert(userLessonStarts)
      .values({ userId: req.user.id, lessonId })
      .onConflictDoNothing()
  }

  const moduleLessons = await db
    .select({ id: lessons.id })
    .from(lessons)
    .where(and(eq(lessons.moduleId, lesson.moduleId), eq(lessons.status, PUBLISHED)))
    .orderBy(asc(lessons.orderIndex), asc(lessons.id))
  const position = moduleLessons.findIndex((l) => l.id === lessonId)
  const nextLesson = position >= 0 ? moduleLessons[position + 1] : undefined

  return res.status(200).json({
    id: lesson.id,
    module_id: lesson.moduleId,
    module_title: lesson.moduleTitle,
    path_title: lesson.pathTitle,
    title: lesson.title,
    content_markdown: lesson.contentMarkdown,
    estimated_minutes: lesson.estimatedMinutes,
    position_in_module: position + 1,
    lessons_in_module: moduleLessons.length,
    next_lesson_id: nextLesson ? nextLesson.id : null,
    is_completed: Boolean(completed),
    has_quiz: Boolean(quiz),
  })
}

// POST /api/v1/lessons/:lessonId/complete (BR-09, BR-15)
export async function completeLesson(req, res) {
  const lessonId = parsePositiveInt(req.params.lessonId, 'lessonId')
  const lesson = await getPublishedLessonOrThrow(lessonId)
  await ensurePrerequisiteCompleted(req.user.id, lesson.prerequisiteLessonId)

  const inserted = await db
    .insert(userLessonProgress)
    .values({ userId: req.user.id, lessonId })
    .onConflictDoNothing()
    .returning({ id: userLessonProgress.id })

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
    // BR-12: only the first completion earns XP.
    xp_awarded: inserted.length > 0 ? XP_PER_LESSON : 0,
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

  const quiz = await getPublishedQuizOrThrow(quizId)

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

  // BR-12: XP is earned once per quiz, on the first passing attempt.
  const [earlierPass] = passed
    ? await db
        .select({ id: quizAttempts.id })
        .from(quizAttempts)
        .where(
          and(
            eq(quizAttempts.userId, req.user.id),
            eq(quizAttempts.quizId, quizId),
            eq(quizAttempts.passed, true),
          ),
        )
        .limit(1)
    : []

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
    passing_score: quiz.passingScore,
    correct_count: correctCount,
    total_questions: questions.length,
    passed,
    xp_awarded: passed && !earlierPass ? XP_PER_PASSED_QUIZ : 0,
    completed_at: attempt.completedAt.toISOString(),
    feedback,
  })
}

const checkAnswerSchema = z.object({
  selected_option_id: z.number().int().positive(),
})

// POST /api/v1/quizzes/:quizId/questions/:questionId/check (HU 3.2, BR-10)
// Immediate per-question feedback. Nothing is stored: only an attempt counts for XP and history.
export async function checkQuizAnswer(req, res) {
  const quizId = parsePositiveInt(req.params.quizId, 'quizId')
  const questionId = parsePositiveInt(req.params.questionId, 'questionId')

  const parsed = checkAnswerSchema.safeParse(req.body)
  if (!parsed.success) {
    return res.status(400).json({ errors: fieldErrors(parsed.error) })
  }

  const quiz = await getPublishedQuizOrThrow(quizId)
  await ensurePrerequisiteCompleted(req.user.id, quiz.prerequisiteLessonId)

  const [question] = await db
    .select({ id: quizQuestions.id, explanation: quizQuestions.explanation })
    .from(quizQuestions)
    .where(and(eq(quizQuestions.id, questionId), eq(quizQuestions.quizId, quizId)))
  if (!question) {
    throw new ApiError(404, 'Question not found')
  }

  const options = await db
    .select({ id: quizOptions.id, isCorrect: quizOptions.isCorrect })
    .from(quizOptions)
    .where(eq(quizOptions.questionId, questionId))

  const selected = options.find((o) => o.id === parsed.data.selected_option_id)
  if (!selected) {
    throw new ApiError(422, `Option ${parsed.data.selected_option_id} does not belong to question ${questionId}`)
  }
  const correct = options.find((o) => o.isCorrect)

  return res.status(200).json({
    question_id: questionId,
    is_correct: Boolean(selected.isCorrect),
    correct_option_id: correct ? correct.id : null,
    explanation: question.explanation,
  })
}

// GET /api/v1/users/me/next-lesson (HU 3.1: continue where I stopped)
export async function getNextLesson(req, res) {
  const published = await db
    .select({
      id: lessons.id,
      title: lessons.title,
      estimatedMinutes: lessons.estimatedMinutes,
      prerequisiteLessonId: lessons.prerequisiteLessonId,
      moduleId: learningModules.id,
      moduleTitle: learningModules.title,
      pathTitle: learningPaths.title,
    })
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
    .orderBy(
      asc(learningPaths.orderIndex),
      asc(learningPaths.id),
      asc(learningModules.orderIndex),
      asc(learningModules.id),
      asc(lessons.orderIndex),
      asc(lessons.id),
    )

  const completedRows = await db
    .select({ lessonId: userLessonProgress.lessonId })
    .from(userLessonProgress)
    .where(eq(userLessonProgress.userId, req.user.id))
  const startedRows = await db
    .select({ lessonId: userLessonStarts.lessonId, startedAt: userLessonStarts.startedAt })
    .from(userLessonStarts)
    .where(eq(userLessonStarts.userId, req.user.id))

  const completedSet = new Set(completedRows.map((r) => r.lessonId))
  const startedAtByLesson = new Map(startedRows.map((r) => [r.lessonId, r.startedAt.getTime()]))

  const available = published.filter(
    (l) =>
      !completedSet.has(l.id) &&
      (l.prerequisiteLessonId === null || completedSet.has(l.prerequisiteLessonId)),
  )

  // Prefer the lesson opened most recently and left unfinished; otherwise the first one not started.
  const inProgress = available
    .filter((l) => startedAtByLesson.has(l.id))
    .sort((a, b) => startedAtByLesson.get(b.id) - startedAtByLesson.get(a.id))
  const next = inProgress[0] ?? available[0]

  if (!next) {
    return res.status(200).json({ next_lesson: null })
  }

  const inModule = published.filter((l) => l.moduleId === next.moduleId)
  return res.status(200).json({
    next_lesson: {
      lesson_id: next.id,
      title: next.title,
      estimated_minutes: next.estimatedMinutes,
      module_id: next.moduleId,
      module_title: next.moduleTitle,
      path_title: next.pathTitle,
      position_in_module: inModule.findIndex((l) => l.id === next.id) + 1,
      lessons_in_module: inModule.length,
      progress_status: startedAtByLesson.has(next.id) ? 'IN_PROGRESS' : 'NOT_STARTED',
    },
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
