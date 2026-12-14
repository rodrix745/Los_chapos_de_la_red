import { useEffect, useState } from "react"
import { Link, useParams } from "@tanstack/react-router"
import { AppHeader } from "../../components/AppHeader"
import { LoadError } from "./components/LoadError"
import { loadErrorMessage } from "./models/errors"
import { StatusBadge } from "./components/StatusBadge"
import { lessonState, minutesLabel, toId } from "./models/status"
import { listLearningPaths, listModuleLessons, type LessonSummary } from "./services/learn-service"

type Loaded = { moduleId: number; moduleTitle: string; pathTitle: string; lessons: LessonSummary[] }
type Failed = { moduleId: number; message: string }

export function ModulePage() {
  const { moduleId: rawModuleId } = useParams({ from: "/learn/modules/$moduleId" })
  const moduleId = toId(rawModuleId)
  const [data, setData] = useState<Loaded | null>(null)
  const [failed, setFailed] = useState<Failed | null>(null)

  useEffect(() => {
    if (moduleId === null) return
    const controller = new AbortController()
    Promise.all([listModuleLessons(moduleId, controller.signal), listLearningPaths(controller.signal)])
      .then(([lessons, paths]) => {
        const path = paths.find((p) => p.modules.some((m) => m.id === moduleId))
        const module = path?.modules.find((m) => m.id === moduleId)
        setData({ moduleId, moduleTitle: module?.title ?? "Module", pathTitle: path?.title ?? "Learn", lessons })
      })
      .catch((e) => {
        if (!controller.signal.aborted) setFailed({ moduleId, message: loadErrorMessage(e, "that module") })
      })
    return () => controller.abort()
  }, [moduleId])

  const shown = data && data.moduleId === moduleId ? data : null
  const error = moduleId === null ? "We could not find that module." : failed?.moduleId === moduleId ? failed.message : null

  return (
    <div className="app-page">
      <AppHeader />
      <main className="learn-page">
        <Link to="/learn" className="learn-back">← Back to the learning paths</Link>
        {error && <LoadError message={error} />}
        {!error && !shown && <p className="budget-meta" role="status">Loading…</p>}
        {shown && (
          <>
            <p className="auth-eyebrow">{shown.pathTitle}</p>
            <h1 className="budget-title">{shown.moduleTitle}</h1>
            <p className="budget-lead">Follow the lessons in order. Locked lessons open once you finish the one before them.</p>
            {shown.lessons.length === 0 ? (
              <div className="learn-card"><p className="budget-meta">This module has no published lessons yet.</p></div>
            ) : (
              <ol className="learn-grid learn-lessons">
                {shown.lessons.map((lesson, index) => {
                  const state = lessonState(lesson)
                  const prerequisite = shown.lessons.find((l) => l.id === lesson.prerequisite_lesson_id)
                  return (
                    <li key={lesson.id} className={`learn-card learn-lesson${state === "LOCKED" ? " is-locked" : ""}`}>
                      <StatusBadge state={state} />
                      <h2 className="learn-lesson-title">{index + 1}. {lesson.title}</h2>
                      <p className="budget-meta">{minutesLabel(lesson.estimated_minutes)}</p>
                      {state === "LOCKED" ? (
                        <p className="budget-meta">
                          Complete {prerequisite ? `“${prerequisite.title}”` : "the previous lesson"} to unlock it.
                        </p>
                      ) : (
                        <Link
                          to="/learn/lessons/$lessonId"
                          params={{ lessonId: String(lesson.id) }}
                          className="learn-link"
                        >
                          {state === "COMPLETED" ? "Review lesson" : state === "IN_PROGRESS" ? "Continue lesson" : "Open lesson"} →
                        </Link>
                      )}
                    </li>
                  )
                })}
              </ol>
            )}
          </>
        )}
      </main>
    </div>
  )
}
