import { useEffect, useState } from "react"
import { Link, useNavigate, useParams } from "@tanstack/react-router"
import { isApiError } from "../../api"
import { AppHeader } from "../../components/AppHeader"
import { LoadError } from "./components/LoadError"
import { loadErrorMessage } from "./models/errors"
import { Markdown } from "./components/Markdown"
import { minutesLabel, toId } from "./models/status"
import { completeLesson, getLesson, type LessonDetail } from "./services/learn-service"

type Failed = { lessonId: number; message: string }

export function LessonPage() {
  const { lessonId: rawLessonId } = useParams({ from: "/learn/lessons/$lessonId/" })
  const lessonId = toId(rawLessonId)
  const navigate = useNavigate()
  const [lesson, setLesson] = useState<LessonDetail | null>(null)
  const [failed, setFailed] = useState<Failed | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [justCompleted, setJustCompleted] = useState<{ lessonId: number; xp: number } | null>(null)

  useEffect(() => {
    if (lessonId === null) return
    const controller = new AbortController()
    getLesson(lessonId, controller.signal)
      .then(setLesson)
      .catch((e) => {
        if (!controller.signal.aborted) setFailed({ lessonId, message: loadErrorMessage(e, "that lesson") })
      })
    return () => controller.abort()
  }, [lessonId])

  const shown = lesson && lesson.id === lessonId ? lesson : null
  const error = lessonId === null ? "We could not find that lesson." : failed?.lessonId === lessonId ? failed.message : null

  async function handleFinish() {
    if (!shown || submitting) return
    setSubmitting(true)
    setActionError(null)
    try {
      const result = shown.is_completed ? null : await completeLesson(shown.id)
      if (shown.has_quiz) {
        await navigate({ to: "/learn/lessons/$lessonId/quiz", params: { lessonId: String(shown.id) } })
        return
      }
      setLesson({ ...shown, is_completed: true })
      setJustCompleted({ lessonId: shown.id, xp: result?.xp_awarded ?? 0 })
    } catch (e) {
      setActionError(
        isApiError(e) && e.status === 409
          ? "This lesson is locked. Complete the previous lesson first."
          : "We could not save your progress. Try again.",
      )
    } finally {
      setSubmitting(false)
    }
  }

  const completion = shown && justCompleted?.lessonId === shown.id ? justCompleted : null

  return (
    <div className="app-page">
      <AppHeader />
      <main className="learn-page">
        {shown ? (
          <Link to="/learn/modules/$moduleId" params={{ moduleId: String(shown.module_id) }} className="learn-back">
            ← Back to {shown.module_title}
          </Link>
        ) : (
          <Link to="/learn" className="learn-back">← Back to the learning paths</Link>
        )}
        {error && <LoadError message={error} />}
        {!error && !shown && <p className="budget-meta" role="status">Loading…</p>}
        {shown && (
          <>
            <p className="auth-eyebrow">
              {shown.path_title} · Lesson {shown.position_in_module} of {shown.lessons_in_module}
            </p>
            <h1 className="budget-title">{shown.title}</h1>
            <p className="budget-lead">Reading time: {minutesLabel(shown.estimated_minutes)}</p>
            <div className="budget-layout">
              <article className="learn-card" aria-label="Lesson content">
                <Markdown>{shown.content_markdown}</Markdown>

                {actionError && <p className="auth-form-error" role="alert">{actionError}</p>}

                {completion && (
                  <p className="budget-status" role="status">
                    ✓ Lesson completed{completion.xp > 0 ? ` · +${completion.xp} XP` : ""}
                  </p>
                )}
                {!completion && shown.is_completed && (
                  <p className="budget-status" role="status">✓ You already completed this lesson.</p>
                )}

                <div className="budget-actions">
                  {!shown.is_completed && (
                    <button type="button" className="budget-primary" onClick={handleFinish} aria-disabled={submitting}>
                      {submitting ? "Saving…" : shown.has_quiz ? "Finish reading and take the quiz →" : "Complete lesson"}
                    </button>
                  )}
                  {shown.is_completed && shown.has_quiz && (
                    <Link
                      to="/learn/lessons/$lessonId/quiz"
                      params={{ lessonId: String(shown.id) }}
                      className="budget-primary"
                    >
                      Check what I learned →
                    </Link>
                  )}
                  {shown.is_completed && shown.next_lesson_id !== null && (
                    <Link
                      to="/learn/lessons/$lessonId"
                      params={{ lessonId: String(shown.next_lesson_id) }}
                      className="budget-secondary"
                    >
                      Next lesson →
                    </Link>
                  )}
                  {shown.is_completed && shown.next_lesson_id === null && (
                    <Link
                      to="/learn/modules/$moduleId"
                      params={{ moduleId: String(shown.module_id) }}
                      className="budget-secondary"
                    >
                      Back to the module
                    </Link>
                  )}
                </div>
              </article>
              <aside className="budget-aside" aria-label="Study tip">
                <div className="budget-aside-copy">
                  <h2>A tip on board</h2>
                  <p>Short and often beats long and rare. A couple of minutes a day builds the habit.</p>
                </div>
                <div className="finlearn-mascot mascot-guide" aria-hidden="true" />
              </aside>
            </div>
          </>
        )}
      </main>
    </div>
  )
}
