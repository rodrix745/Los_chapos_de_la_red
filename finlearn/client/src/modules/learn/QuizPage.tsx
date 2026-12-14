import { useEffect, useRef, useState } from "react"
import { Link, useParams } from "@tanstack/react-router"
import { AppHeader } from "../../components/AppHeader"
import { LoadError } from "./components/LoadError"
import { loadErrorMessage } from "./models/errors"
import { ProgressBar } from "./components/ProgressBar"
import { QuizResults } from "./components/QuizResults"
import { toId } from "./models/status"
import {
  checkAnswer,
  getLesson,
  getLessonQuiz,
  submitQuizAttempt,
  type AnswerCheck,
  type LessonDetail,
  type Quiz,
  type QuizAttempt,
} from "./services/learn-service"

type Loaded = { lessonId: number; quiz: Quiz; lesson: LessonDetail }
type Failed = { lessonId: number; message: string }
// What the learner picked for each question, and what the server said about it.
export type Answers = Record<number, { selectedOptionId: number; check: AnswerCheck }>

export function QuizPage() {
  const { lessonId: rawLessonId } = useParams({ from: "/learn/lessons/$lessonId/quiz" })
  const lessonId = toId(rawLessonId)
  const [data, setData] = useState<Loaded | null>(null)
  const [failed, setFailed] = useState<Failed | null>(null)

  useEffect(() => {
    if (lessonId === null) return
    const controller = new AbortController()
    Promise.all([getLessonQuiz(lessonId, controller.signal), getLesson(lessonId, controller.signal)])
      .then(([quiz, lesson]) => setData({ lessonId, quiz, lesson }))
      .catch((e) => {
        if (!controller.signal.aborted) setFailed({ lessonId, message: loadErrorMessage(e, "that quiz") })
      })
    return () => controller.abort()
  }, [lessonId])

  const shown = data && data.lessonId === lessonId ? data : null
  const error = lessonId === null ? "We could not find that quiz." : failed?.lessonId === lessonId ? failed.message : null

  return (
    <div className="app-page">
      <AppHeader />
      <main className="learn-page">
        <Link
          to="/learn/lessons/$lessonId"
          params={{ lessonId: String(lessonId ?? 0) }}
          className="learn-back"
        >
          ← Back to the lesson
        </Link>
        {error && <LoadError message={error} />}
        {!error && !shown && <p className="budget-meta" role="status">Loading…</p>}
        {shown && <QuizRunner key={shown.quiz.id} quiz={shown.quiz} lesson={shown.lesson} />}
      </main>
    </div>
  )
}

function QuizRunner({ quiz, lesson }: { quiz: Quiz; lesson: LessonDetail }) {
  const [index, setIndex] = useState(0)
  const [selected, setSelected] = useState<number | null>(null)
  const [answers, setAnswers] = useState<Answers>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState<QuizAttempt | null>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)

  // Move focus to the new question or to the results so keyboard and screen-reader users follow along.
  useEffect(() => {
    headingRef.current?.focus()
  }, [index, attempt])

  const total = quiz.questions.length
  const question = quiz.questions[index]

  function restart() {
    setIndex(0)
    setSelected(null)
    setAnswers({})
    setAttempt(null)
    setError(null)
  }

  if (total === 0) {
    return (
      <div className="learn-card">
        <p className="budget-meta">This quiz has no questions yet.</p>
      </div>
    )
  }

  if (attempt) {
    return <QuizResults quiz={quiz} lesson={lesson} answers={answers} attempt={attempt} headingRef={headingRef} onRetry={restart} />
  }

  const current = answers[question.id]
  const isLast = index === total - 1

  async function handlePrimary() {
    if (busy) return
    setError(null)
    setBusy(true)
    try {
      if (!current) {
        if (selected === null) return
        const check = await checkAnswer(quiz.id, question.id, selected)
        setAnswers((prev) => ({ ...prev, [question.id]: { selectedOptionId: selected, check } }))
      } else if (!isLast) {
        setIndex(index + 1)
        setSelected(null)
      } else {
        const result = await submitQuizAttempt(
          quiz.id,
          quiz.questions.map((q) => ({ question_id: q.id, selected_option_id: answers[q.id].selectedOptionId })),
        )
        setAttempt(result)
      }
    } catch {
      setError(
        current
          ? "We could not submit your answers. Try again."
          : "We could not check your answer. Try again.",
      )
    } finally {
      setBusy(false)
    }
  }

  const primaryLabel = busy
    ? current ? "Submitting…" : "Checking…"
    : !current ? "Check answer" : isLast ? "See my results" : "Next question →"

  return (
    <>
      <p className="auth-eyebrow">Put it into practice · {lesson.module_title}</p>
      <h1 className="budget-title" ref={headingRef} tabIndex={-1}>Now it’s your turn.</h1>
      <p className="budget-lead">Question {index + 1} of {total} · {lesson.title}</p>
      <div className="budget-layout">
        <section className="learn-card" aria-label={`Question ${index + 1} of ${total}`}>
          <ProgressBar value={index + (current ? 1 : 0)} max={total} label="Quiz progress" />
          <fieldset className="learn-question" key={question.id}>
            <legend>{question.prompt}</legend>
            {question.options.map((option) => {
              const picked = (current?.selectedOptionId ?? selected) === option.id
              const isCorrect = current?.check.correct_option_id === option.id
              const isWrong = Boolean(current) && picked && !current?.check.is_correct
              return (
                <label
                  key={option.id}
                  className={`learn-option${picked ? " is-picked" : ""}${isCorrect ? " is-correct" : ""}${isWrong ? " is-wrong" : ""}`}
                >
                  <input
                    type="radio"
                    name={`question-${question.id}`}
                    value={option.id}
                    checked={picked}
                    disabled={Boolean(current) || busy}
                    onChange={() => setSelected(option.id)}
                  />
                  <span>{option.text}</span>
                  {isCorrect && <strong className="learn-option-tag">✓ Correct answer</strong>}
                  {isWrong && <strong className="learn-option-tag">✗ Your answer</strong>}
                </label>
              )
            })}
          </fieldset>

          <div aria-live="polite">
            {current && (
              <div className={`learn-feedback ${current.check.is_correct ? "is-correct" : "is-wrong"}`}>
                <strong>{current.check.is_correct ? "Correct!" : "Not quite."}</strong>
                {current.check.explanation && <p>{current.check.explanation}</p>}
              </div>
            )}
          </div>
          {error && <p className="auth-form-error" role="alert">{error}</p>}

          <div className="budget-actions">
            <button
              type="button"
              className="budget-primary"
              onClick={handlePrimary}
              // aria-disabled (not disabled) while busy, so a keyboard user keeps focus on the button.
              aria-disabled={busy}
              disabled={!current && selected === null}
            >
              {primaryLabel}
            </button>
          </div>
          {!current && selected === null && <p className="budget-disclaimer">Choose an answer to continue.</p>}
        </section>
        <aside className="budget-aside" aria-label="Quiz tip">
          <div className="budget-aside-copy">
            <h2>Learn with every try</h2>
            <p>An answer is a chance to understand the concept better. You can retake the quiz as many times as you like.</p>
          </div>
          <div className="finlearn-mascot mascot-pointing" aria-hidden="true" />
        </aside>
      </div>
    </>
  )
}
