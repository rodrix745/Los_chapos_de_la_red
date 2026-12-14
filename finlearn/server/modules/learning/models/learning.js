// Learning model: data access and lesson/quiz rules. No HTTP here.
import { and, asc, desc, eq, inArray } from 'drizzle-orm'
import { db } from '../../../settings/db.js'
import { ApiError } from '../../../middleware/errors.js'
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
} from '../schema.js'
import { XP_PER_LESSON, XP_PER_PASSED_QUIZ } from '../../gamification/models/gamification.js'

const PUBLISHED = 'PUBLISHED'

// HU 3.1: a lesson is completed, in progress (opened but not completed) or not started.
export function lessonProgressStatus(lessonId, completedSet, startedSet) {
  if (completedSet.has(lessonId)) return 'COMPLETED'
  if (startedSet.has(lessonId)) return 'IN_PROGRESS'
  return 'NOT_STARTED'
}

// Returns the published lesson (with module/path titles) or undefined.
export async function findPublishedLesson(lessonId) {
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
  return row
}

// Returns the published quiz (with its lesson prerequisite) or undefined.
export async function findPublishedQuiz(quizId) {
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
  return quiz
}

// Gate for lessons and quizzes: the prerequisite must be completed first.
export async function assertPrerequisiteCompleted(userId, prerequisiteLessonId) {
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

// GET /api/v1/learning-paths (BR-15): published paths with per-module
// lesson counts for the progress bars (HU 3.1).
export async function getPathsOverview(userId) {
  const paths = await db
    .select({
      id: learningPaths.id,
      title: learningPaths.title,
      description: learningPaths.description,
    })
    .from(learningPaths)
    .where(eq(learningPaths.status, PUBLISHED))
    .orderBy(asc(learningPaths.orderIndex), asc(learningPaths.id))

  if (paths.length === 0) return []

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
    .where(eq(userLessonProgress.userId, userId))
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

  return paths.map((path) => ({
    ...path,
    modules: modulesByPath.get(path.id) ?? [],
  }))
}

// GET /api/v1/modules/:moduleId/lessons (BR-09, BR-15): published lessons of a
// published module with the user's lock/completion state.
export async function getModuleLessonsForUser(moduleId, userId) {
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
  if (!mod) return null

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
    .where(eq(userLessonProgress.userId, userId))
  const startedRows = await db
    .select({ lessonId: userLessonStarts.lessonId })
    .from(userLessonStarts)
    .where(eq(userLessonStarts.userId, userId))

  const completedSet = new Set(progressRows.map((r) => r.lessonId))
  const startedSet = new Set(startedRows.map((r) => r.lessonId))

  return publishedLessons.map((lesson) => ({
    id: lesson.id,
    title: lesson.title,
    estimated_minutes: lesson.estimated_minutes,
    prerequisite_lesson_id: lesson.prerequisite_lesson_id,
    is_locked:
      lesson.prerequisite_lesson_id !== null && !completedSet.has(lesson.prerequisite_lesson_id),
    is_completed: completedSet.has(lesson.id),
    progress_status: lessonProgressStatus(lesson.id, completedSet, startedSet),
  }))
}

// GET /api/v1/lessons/:lessonId (BR-09, BR-15): lesson data, quiz flag,
// completion, in-module position and next lesson. Opening registers the
// lesson as started (RF-07, idempotent on a GET).
export async function getLessonDetailForUser(lessonId, userId) {
  const lesson = await findPublishedLesson(lessonId)
  if (!lesson) return null
  await assertPrerequisiteCompleted(userId, lesson.prerequisiteLessonId)

  const [quiz] = await db
    .select({ id: quizzes.id })
    .from(quizzes)
    .where(eq(quizzes.lessonId, lessonId))

  const [completed] = await db
    .select({ id: userLessonProgress.id })
    .from(userLessonProgress)
    .where(and(eq(userLessonProgress.userId, userId), eq(userLessonProgress.lessonId, lessonId)))

  if (!completed) {
    await db
      .insert(userLessonStarts)
      .values({ userId, lessonId })
      .onConflictDoNothing()
  }

  const moduleLessons = await db
    .select({ id: lessons.id })
    .from(lessons)
    .where(and(eq(lessons.moduleId, lesson.moduleId), eq(lessons.status, PUBLISHED)))
    .orderBy(asc(lessons.orderIndex), asc(lessons.id))
  const position = moduleLessons.findIndex((l) => l.id === lessonId)
  const nextLesson = position >= 0 ? moduleLessons[position + 1] : undefined

  return {
    lesson,
    hasQuiz: Boolean(quiz),
    isCompleted: Boolean(completed),
    positionInModule: position + 1,
    lessonsInModule: moduleLessons.length,
    nextLessonId: nextLesson ? nextLesson.id : null,
  }
}

// POST /api/v1/lessons/:lessonId/complete (BR-09, BR-15).
// BR-12: only the first completion earns XP.
export async function completeLessonForUser(lessonId, userId) {
  const lesson = await findPublishedLesson(lessonId)
  if (!lesson) return null
  await assertPrerequisiteCompleted(userId, lesson.prerequisiteLessonId)

  const inserted = await db
    .insert(userLessonProgress)
    .values({ userId, lessonId })
    .onConflictDoNothing()
    .returning({ id: userLessonProgress.id })

  const [progress] = await db
    .select({ completedAt: userLessonProgress.completedAt })
    .from(userLessonProgress)
    .where(and(eq(userLessonProgress.userId, userId), eq(userLessonProgress.lessonId, lessonId)))

  return { completedAt: progress.completedAt, xpAwarded: inserted.length > 0 ? XP_PER_LESSON : 0 }
}

// GET /api/v1/lessons/:lessonId/quiz (BR-15): questions with grouped options.
export async function getLessonQuizForUser(lessonId, userId) {
  const lesson = await findPublishedLesson(lessonId)
  if (!lesson) return null
  await assertPrerequisiteCompleted(userId, lesson.prerequisiteLessonId)

  const [quiz] = await db
    .select({ id: quizzes.id, lessonId: quizzes.lessonId })
    .from(quizzes)
    .where(eq(quizzes.lessonId, lessonId))
  if (!quiz) {
    throw new ApiError(404, 'Quiz not found for this lesson')
  }

  return { quiz, questions: await getQuizQuestionsWithOptions(quiz.id) }
}

export async function getQuizQuestionsWithOptions(quizId) {
  const questions = await db
    .select({ id: quizQuestions.id, prompt: quizQuestions.prompt })
    .from(quizQuestions)
    .where(eq(quizQuestions.quizId, quizId))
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

  return questions.map((q) => ({
    id: q.id,
    prompt: q.prompt,
    options: optionsByQuestion.get(q.id) ?? [],
  }))
}

// POST /api/v1/quizzes/:quizId/attempts (BR-10): grades the attempt, applies
// the duplicate/coverage rules and stores it.
// BR-12: XP is earned once per quiz, on the first passing attempt.
export async function submitQuizAttemptForUser(quiz, userId, answers) {
  const questions = await db
    .select({
      id: quizQuestions.id,
      explanation: quizQuestions.explanation,
    })
    .from(quizQuestions)
    .where(eq(quizQuestions.quizId, quiz.id))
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
  for (const ans of answers) {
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

  const [earlierPass] = passed
    ? await db
        .select({ id: quizAttempts.id })
        .from(quizAttempts)
        .where(
          and(
            eq(quizAttempts.userId, userId),
            eq(quizAttempts.quizId, quiz.id),
            eq(quizAttempts.passed, true),
          ),
        )
        .limit(1)
    : []

  const [attempt] = await db
    .insert(quizAttempts)
    .values({
      userId,
      quizId: quiz.id,
      scorePercentage,
      passed,
    })
    .returning({
      id: quizAttempts.id,
      completedAt: quizAttempts.completedAt,
    })

  return {
    attempt,
    scorePercentage,
    correctCount,
    totalQuestions: questions.length,
    passed,
    xpAwarded: passed && !earlierPass ? XP_PER_PASSED_QUIZ : 0,
    feedback,
  }
}

// POST /api/v1/quizzes/:quizId/questions/:questionId/check (HU 3.2, BR-10):
// immediate feedback. Nothing is stored: only an attempt counts for XP and history.
export async function checkQuizAnswerForUser(quiz, questionId, selectedOptionId) {
  const [question] = await db
    .select({ id: quizQuestions.id, explanation: quizQuestions.explanation })
    .from(quizQuestions)
    .where(and(eq(quizQuestions.id, questionId), eq(quizQuestions.quizId, quiz.id)))
  if (!question) {
    throw new ApiError(404, 'Question not found')
  }

  const options = await db
    .select({ id: quizOptions.id, isCorrect: quizOptions.isCorrect })
    .from(quizOptions)
    .where(eq(quizOptions.questionId, questionId))

  const selected = options.find((o) => o.id === selectedOptionId)
  if (!selected) {
    throw new ApiError(422, `Option ${selectedOptionId} does not belong to question ${questionId}`)
  }
  const correct = options.find((o) => o.isCorrect)

  return {
    questionId,
    isCorrect: Boolean(selected.isCorrect),
    correctOptionId: correct ? correct.id : null,
    explanation: question.explanation,
  }
}

// GET /api/v1/users/me/next-lesson (HU 3.1): the most recently opened
// unfinished lesson; otherwise the first available one. Null when done.
export async function getNextLessonForUser(userId) {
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
    .where(eq(userLessonProgress.userId, userId))
  const startedRows = await db
    .select({ lessonId: userLessonStarts.lessonId, startedAt: userLessonStarts.startedAt })
    .from(userLessonStarts)
    .where(eq(userLessonStarts.userId, userId))

  const completedSet = new Set(completedRows.map((r) => r.lessonId))
  const startedAtByLesson = new Map(startedRows.map((r) => [r.lessonId, r.startedAt.getTime()]))

  const available = published.filter(
    (l) =>
      !completedSet.has(l.id) &&
      (l.prerequisiteLessonId === null || completedSet.has(l.prerequisiteLessonId)),
  )

  const inProgress = available
    .filter((l) => startedAtByLesson.has(l.id))
    .sort((a, b) => startedAtByLesson.get(b.id) - startedAtByLesson.get(a.id))
  const next = inProgress[0] ?? available[0]

  if (!next) return null

  const inModule = published.filter((l) => l.moduleId === next.moduleId)
  return {
    lesson_id: next.id,
    title: next.title,
    estimated_minutes: next.estimatedMinutes,
    module_id: next.moduleId,
    module_title: next.moduleTitle,
    path_title: next.pathTitle,
    position_in_module: inModule.findIndex((l) => l.id === next.id) + 1,
    lessons_in_module: inModule.length,
    progress_status: startedAtByLesson.has(next.id) ? 'IN_PROGRESS' : 'NOT_STARTED',
  }
}

// GET /api/v1/users/me/progress (HU 3.8)
export async function getProgressSummaryForUser(userId) {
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
    .where(eq(userLessonProgress.userId, userId))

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
    .where(eq(quizAttempts.userId, userId))
    .orderBy(desc(quizAttempts.completedAt), desc(quizAttempts.id))
    .limit(10)

  return {
    completedCount,
    totalPublished,
    completionPercentage,
    recentAttempts,
  }
}
