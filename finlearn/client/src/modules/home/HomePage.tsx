import { useEffect, useState } from "react"
import { Link } from "@tanstack/react-router"
import { AppHeader } from "../../components/AppHeader"
import { ProgressBar } from "../learn/components/ProgressBar"
import { minutesLabel } from "../learn/models/status"
import { getNextLesson, type NextLesson } from "../learn/services/learn-service"
import { profileService, type Profile } from "./services/profile-service"
import { gamificationService, type GamificationStatus } from "./services/gamification-service"

// The route guard guarantees the token exists here; a rejected 401 is
// handled centrally by api.ts. Gamification and the next lesson are
// non-critical: the dashboard still renders when they fail.
export function HomePage() {
  const [profile, setProfile] = useState<Profile | null>(null)
  const [next, setNext] = useState<NextLesson | null>(null)
  const [nextFailed, setNextFailed] = useState(false)
  const [gamification, setGamification] = useState<GamificationStatus | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const controller = new AbortController()
    Promise.allSettled([
      profileService(controller.signal),
      getNextLesson(controller.signal),
      gamificationService(controller.signal),
    ]).then(([profileResult, nextResult, gamificationResult]) => {
      if (controller.signal.aborted) return
      if (profileResult.status === "fulfilled") setProfile(profileResult.value)
      if (nextResult.status === "fulfilled") setNext(nextResult.value.next_lesson)
      else setNextFailed(true)
      if (gamificationResult.status === "fulfilled") setGamification(gamificationResult.value)
      setLoading(false)
    })
    return () => controller.abort()
  }, [])

  return (
    <div className="app-page">
      <AppHeader />
      <main className="budget-page">
        <p className="auth-eyebrow">Home</p>
        <h1 className="budget-title">
          {profile ? (
            <>
              Welcome back, <span data-testid="nickname">{profile.nickname}</span>.
            </>
          ) : (
            "Welcome back."
          )}
        </h1>
        <p className="budget-lead">
          Learn something new and apply it to your next budget.
        </p>

        {loading && <p className="budget-meta" role="status">Loading…</p>}

        {!loading && (
          <div className="budget-layout">
            <div style={{ display: "grid", gap: 24 }}>
              {!nextFailed && next && <NextStepCard next={next} />}
              {nextFailed && (
                <div className="learn-card">
                  <p className="budget-meta">Could not load your next lesson. Try again later.</p>
                </div>
              )}
              {!nextFailed && !next && (
                <div className="learn-card">
                  <p className="budget-meta">
                    You have completed every published lesson. Check back soon.
                  </p>
                  <Link to="/learn" className="learn-link">
                    Review your paths →
                  </Link>
                </div>
              )}

              <ul className="learn-grid" style={{ marginTop: 0 }}>
                <li className="learn-card">
                  <p className="auth-eyebrow" style={{ margin: 0 }}>Learn</p>
                  <h2 className="learn-module-title">Explore your paths</h2>
                  <p className="budget-meta">Savings, debt and budgeting.</p>
                  <Link to="/learn" className="learn-link">
                    Go to Learn →
                  </Link>
                </li>
                <li className="learn-card">
                  <p className="auth-eyebrow" style={{ margin: 0 }}>Plan</p>
                  <h2 className="learn-module-title">Organize your income</h2>
                  <p className="budget-meta">Create your first monthly plan.</p>
                  <Link to="/budget" className="learn-link">
                    Go to My budget →
                  </Link>
                </li>
              </ul>

              {!profile && (
                <p className="budget-meta">Could not load your profile.</p>
              )}
            </div>

            <aside className="learn-card" aria-labelledby="home-progress-title">
              <h2 id="home-progress-title" className="budget-card-title">Your progress</h2>
              {gamification ? (
                <>
                  <p className="budget-meta" style={{ marginBottom: 0 }}>
                    Level {gamification.current_level} · {gamification.total_xp} XP ·{" "}
                    {gamification.xp_to_next_level} XP to the next level
                  </p>
                  <p className="budget-meta" style={{ marginBottom: 0 }}>
                    Current streak: {gamification.current_streak_days}{" "}
                    {gamification.current_streak_days === 1 ? "day" : "days"}
                  </p>
                </>
              ) : (
                <p className="budget-meta">Your progress is unavailable right now.</p>
              )}
            </aside>
          </div>
        )}
      </main>
    </div>
  )
}

function NextStepCard({ next }: { next: NextLesson }) {
  const eyebrow =
    next.progress_status === "IN_PROGRESS" ? "Pick up where you left off" : "Your next step"
  return (
    <section className="learn-card learn-continue" aria-labelledby="next-step-title">
      <p className="auth-eyebrow" style={{ margin: 0 }}>{eyebrow}</p>
      <h2 id="next-step-title" className="learn-continue-title">{next.title}</h2>
      <p className="budget-meta" style={{ marginBottom: 0 }}>
        {next.path_title} · {next.module_title} · Lesson {next.position_in_module} of{" "}
        {next.lessons_in_module} · {minutesLabel(next.estimated_minutes)}
      </p>
      <ProgressBar
        value={next.position_in_module}
        max={next.lessons_in_module}
        label={`${next.module_title}: lessons completed`}
      />
      <Link
        to="/learn/lessons/$lessonId"
        params={{ lessonId: String(next.lesson_id) }}
        className="budget-primary learn-cta"
      >
        Continue lesson →
      </Link>
    </section>
  )
}
