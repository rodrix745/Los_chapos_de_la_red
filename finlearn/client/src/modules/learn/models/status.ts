import type { LessonSummary, LearningModule, ProgressStatus } from "../services/learn-service"

export type LessonState = ProgressStatus | "LOCKED"

export function lessonState(lesson: LessonSummary): LessonState {
  return lesson.is_locked ? "LOCKED" : lesson.progress_status
}

export const STATE_LABEL: Record<LessonState, string> = {
  COMPLETED: "Completed",
  IN_PROGRESS: "In progress",
  NOT_STARTED: "Not started",
  LOCKED: "Locked",
}

export const STATE_ICON: Record<LessonState, string> = {
  COMPLETED: "✓",
  IN_PROGRESS: "→",
  NOT_STARTED: "○",
  LOCKED: "🔒",
}

export function moduleState(module: LearningModule): ProgressStatus {
  if (module.lessons_total > 0 && module.lessons_completed >= module.lessons_total) return "COMPLETED"
  if (module.lessons_completed > 0) return "IN_PROGRESS"
  return "NOT_STARTED"
}

export function minutesLabel(minutes: number) {
  return minutes === 1 ? "1 minute" : `${minutes} minutes`
}

// Route params arrive as strings; anything that is not a positive integer is "not found".
export function toId(raw: string): number | null {
  const id = Number(raw)
  return Number.isInteger(id) && id > 0 ? id : null
}
