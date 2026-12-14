import { api } from "../../../api"

export type ProgressStatus = "NOT_STARTED" | "IN_PROGRESS" | "COMPLETED"

export type LearningModule = {
  id: number
  title: string
  order_index: number
  lessons_total: number
  lessons_completed: number
}

export type LearningPath = {
  id: number
  title: string
  description: string
  modules: LearningModule[]
}

export type LessonSummary = {
  id: number
  title: string
  estimated_minutes: number
  prerequisite_lesson_id: number | null
  is_locked: boolean
  is_completed: boolean
  progress_status: ProgressStatus
}

export type LessonDetail = {
  id: number
  module_id: number
  module_title: string
  path_title: string
  title: string
  content_markdown: string
  estimated_minutes: number
  position_in_module: number
  lessons_in_module: number
  next_lesson_id: number | null
  is_completed: boolean
  has_quiz: boolean
}

export type LessonCompletion = {
  lesson_id: number
  completed: boolean
  completed_at: string
  xp_awarded: number
}

export type NextLesson = {
  lesson_id: number
  title: string
  estimated_minutes: number
  module_id: number
  module_title: string
  path_title: string
  position_in_module: number
  lessons_in_module: number
  progress_status: "NOT_STARTED" | "IN_PROGRESS"
}

export type Quiz = {
  id: number
  lesson_id: number
  questions: { id: number; prompt: string; options: { id: number; text: string }[] }[]
}

export type AnswerCheck = {
  question_id: number
  is_correct: boolean
  correct_option_id: number | null
  explanation: string
}

export type QuizAttempt = {
  attempt_id: number
  quiz_id: number
  score_percentage: number
  passing_score: number
  correct_count: number
  total_questions: number
  passed: boolean
  xp_awarded: number
  completed_at: string
  feedback: AnswerCheck[]
}

export function listLearningPaths(signal?: AbortSignal) {
  return api<LearningPath[]>("/learning-paths", { signal })
}

export function listModuleLessons(moduleId: number, signal?: AbortSignal) {
  return api<LessonSummary[]>(`/modules/${moduleId}/lessons`, { signal })
}

// Opening a lesson registers it as started on the server (HU 3.1).
export function getLesson(lessonId: number, signal?: AbortSignal) {
  return api<LessonDetail>(`/lessons/${lessonId}`, { signal })
}

export function completeLesson(lessonId: number) {
  return api<LessonCompletion>(`/lessons/${lessonId}/complete`, { method: "POST" })
}

export function getNextLesson(signal?: AbortSignal) {
  return api<{ next_lesson: NextLesson | null }>("/users/me/next-lesson", { signal })
}

export function getLessonQuiz(lessonId: number, signal?: AbortSignal) {
  return api<Quiz>(`/lessons/${lessonId}/quiz`, { signal })
}

// Immediate feedback for one question. Nothing is stored.
export function checkAnswer(quizId: number, questionId: number, selectedOptionId: number) {
  return api<AnswerCheck>(`/quizzes/${quizId}/questions/${questionId}/check`, {
    method: "POST",
    body: { selected_option_id: selectedOptionId },
  })
}

export function submitQuizAttempt(quizId: number, answers: { question_id: number; selected_option_id: number }[]) {
  return api<QuizAttempt>(`/quizzes/${quizId}/attempts`, { method: "POST", body: { answers } })
}
