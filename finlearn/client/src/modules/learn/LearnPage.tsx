import { useEffect, useState } from "react"
import { Link } from "@tanstack/react-router"
import { AppHeader } from "../../components/AppHeader"
import { LoadError } from "./components/LoadError"
import { loadErrorMessage } from "./models/errors"
import { ProgressBar } from "./components/ProgressBar"
import { StatusBadge } from "./components/StatusBadge"
import { minutesLabel, moduleState } from "./models/status"
import { getNextLesson, listLearningPaths, type LearningPath, type NextLesson } from "./services/learn-service"

type Loaded = { paths: LearningPath[]; next: NextLesson | null }

export function LearnPage() {
  const [data, setData] = useState<Loaded | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    Promise.all([listLearningPaths(controller.signal), getNextLesson(controller.signal)])
      .then(([paths, next]) => setData({ paths, next: next.next_lesson }))
      .catch((e) => {
        if (!controller.signal.aborted) setError(loadErrorMessage(e, "the learning paths"))
      })
    return () => controller.abort()
  }, [])

  return (
    <div className="app-page">
      <AppHeader />
      <main className="learn-page">
        <p className="auth-eyebrow">Learn</p>
        <h1 className="budget-title">A path for every step.</h1>
        <p className="budget-lead">Pick a topic and discover its micro-lessons. Each one takes a couple of minutes.</p>

        {error && <LoadError message={error} />}
        {!error && !data && <p className="budget-meta" role="status">Loading…</p>}

        {data && (
          <>
            {data.next && <ContinueCard next={data.next} />}
            {data.paths.length === 0 && (
              <div className="learn-card">
                <p className="budget-meta">There are no published lessons yet. Check back soon.</p>
              </div>
            )}
            {data.paths.map((path) => (
              <section key={path.id} className="learn-path" aria-labelledby={`path-${path.id}`}>
                <h2 id={`path-${path.id}`} className="learn-path-title">{path.title}</h2>
                {path.description && <p className="budget-meta">{path.description}</p>}
                {path.modules.length === 0 ? (
                  <p className="budget-meta">This path has no modules yet.</p>
                ) : (
                  <ul className="learn-grid">
                    {path.modules.map((module, index) => (
                      <li key={module.id} className="learn-card learn-module">
                        <div className="learn-module-head">
                          <span className="learn-module-number">{String(index + 1).padStart(2, "0")}</span>
                          <StatusBadge state={moduleState(module)} />
                        </div>
                        <h3 className="learn-module-title">{module.title}</h3>
                        <ProgressBar
                          value={module.lessons_completed}
                          max={module.lessons_total}
                          label={`${module.title}: lessons completed`}
                        />
                        <p className="budget-meta">
                          {module.lessons_total === 0
                            ? "No lessons yet"
                            : `${module.lessons_completed} of ${module.lessons_total} lessons completed`}
                        </p>
                        {module.lessons_total > 0 && (
                          <Link
                            to="/learn/modules/$moduleId"
                            params={{ moduleId: String(module.id) }}
                            className="learn-link"
                          >
                            {module.lessons_completed === 0 ? "Start module" : "Open module"} →
                          </Link>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            ))}
          </>
        )}
      </main>
    </div>
  )
}

function ContinueCard({ next }: { next: NextLesson }) {
  return (
    <section className="learn-card learn-continue" aria-labelledby="continue-title">
      <p className="auth-eyebrow">{next.progress_status === "IN_PROGRESS" ? "Pick up where you left off" : "Your next step"}</p>
      <h2 id="continue-title" className="learn-continue-title">{next.title}</h2>
      <p className="budget-meta">
        {next.module_title} · Lesson {next.position_in_module} of {next.lessons_in_module} · {minutesLabel(next.estimated_minutes)}
      </p>
      <Link to="/learn/lessons/$lessonId" params={{ lessonId: String(next.lesson_id) }} className="budget-primary learn-cta">
        Continue lesson →
      </Link>
    </section>
  )
}
