// Learning views: shape API responses. No queries, no business rules.
export function pathsView(paths) {
  return paths
}

export function moduleLessonsView(lessons) {
  return lessons
}

export function lessonDetailView(detail) {
  const { lesson } = detail
  return {
    id: lesson.id,
    module_id: lesson.moduleId,
    module_title: lesson.moduleTitle,
    path_title: lesson.pathTitle,
    title: lesson.title,
    content_markdown: lesson.contentMarkdown,
    estimated_minutes: lesson.estimatedMinutes,
    position_in_module: detail.positionInModule,
    lessons_in_module: detail.lessonsInModule,
    next_lesson_id: detail.nextLessonId,
    is_completed: detail.isCompleted,
    has_quiz: detail.hasQuiz,
  }
}

export function lessonCompletionView(lessonId, completion) {
  return {
    lesson_id: lessonId,
    completed: true,
    completed_at: completion.completedAt.toISOString(),
    xp_awarded: completion.xpAwarded,
  }
}

export function quizView(quiz, questions) {
  return {
    id: quiz.id,
    lesson_id: quiz.lessonId,
    questions,
  }
}

export function attemptView(quiz, result) {
  return {
    attempt_id: result.attempt.id,
    quiz_id: quiz.id,
    score_percentage: result.scorePercentage,
    passing_score: quiz.passingScore,
    correct_count: result.correctCount,
    total_questions: result.totalQuestions,
    passed: result.passed,
    xp_awarded: result.xpAwarded,
    completed_at: result.attempt.completedAt.toISOString(),
    feedback: result.feedback,
  }
}

export function answerCheckView(check) {
  return {
    question_id: check.questionId,
    is_correct: check.isCorrect,
    correct_option_id: check.correctOptionId,
    explanation: check.explanation,
  }
}

export function nextLessonView(nextLesson) {
  return { next_lesson: nextLesson }
}

export function progressSummaryView(summary) {
  return {
    completed_lessons_count: summary.completedCount,
    total_published_lessons: summary.totalPublished,
    completion_percentage: summary.completionPercentage,
    recent_quiz_attempts: summary.recentAttempts.map((a) => ({
      quiz_id: a.quiz_id,
      score_percentage: a.score_percentage,
      completed_at: a.completedAt.toISOString(),
    })),
  }
}

export function adminLessonView(row) {
  return {
    id: row.id,
    module_id: row.moduleId,
    title: row.title,
    content_markdown: row.contentMarkdown,
    estimated_minutes: row.estimatedMinutes,
    order_index: row.orderIndex,
    prerequisite_lesson_id: row.prerequisiteLessonId,
    status: row.status,
  }
}
