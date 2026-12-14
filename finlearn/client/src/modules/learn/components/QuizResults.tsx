import type { RefObject } from "react"
import { Link } from "@tanstack/react-router"
import type { Answers } from "../QuizPage"
import type { LessonDetail, Quiz, QuizAttempt } from "../services/learn-service"

type Props = {
  quiz: Quiz
  lesson: LessonDetail
  answers: Answers
  attempt: QuizAttempt
  headingRef: RefObject<HTMLHeadingElement | null>
  onRetry: () => void
}

export function QuizResults({ quiz, lesson, answers, attempt, headingRef, onRetry }: Props) {
  const optionText = (questionId: number, optionId: number | null) =>
    quiz.questions.find((q) => q.id === questionId)?.options.find((o) => o.id === optionId)?.text ?? "—"

  return (
    <>
      <p className="auth-eyebrow">Your result · {lesson.module_title}</p>
      <h1 className="budget-title" ref={headingRef} tabIndex={-1}>
        {attempt.passed ? "You passed!" : "Keep practicing."}
      </h1>
      <p className="budget-lead">
        {attempt.correct_count} of {attempt.total_questions} correct · {Math.round(attempt.score_percentage)}% · You need {attempt.passing_score}% to pass.
      </p>

      <section className="learn-card" aria-label="Quiz result">
        {attempt.passed ? (
          <p className="budget-status" role="status">
            {attempt.xp_awarded > 0
              ? `✓ Quiz passed · +${attempt.xp_awarded} XP`
              : "✓ Quiz passed. You already earned the XP for this quiz."}
          </p>
        ) : (
          <p className="budget-status is-deficit" role="status">
            You did not reach {attempt.passing_score}% this time. Read the explanations and try again.
          </p>
        )}

        <h2 className="learn-review-title">Review your answers</h2>
        <ol className="learn-review">
          {quiz.questions.map((question, index) => {
            const feedback = attempt.feedback.find((f) => f.question_id === question.id)
            const selectedId = answers[question.id]?.selectedOptionId ?? null
            return (
              <li key={question.id} className={feedback?.is_correct ? "is-correct" : "is-wrong"}>
                <p className="budget-meta">Question {index + 1}</p>
                <p className="learn-review-prompt">{question.prompt}</p>
                <p>
                  <strong>{feedback?.is_correct ? "✓ Correct" : "✗ Incorrect"}</strong> · Your answer: {optionText(question.id, selectedId)}
                </p>
                {!feedback?.is_correct && (
                  <p>Correct answer: {optionText(question.id, feedback?.correct_option_id ?? null)}</p>
                )}
                {feedback?.explanation && <p className="budget-meta">{feedback.explanation}</p>}
              </li>
            )
          })}
        </ol>

        <div className="budget-actions">
          <button type="button" className={attempt.passed ? "budget-secondary" : "budget-primary"} onClick={onRetry}>
            Try again
          </button>
          {attempt.passed && lesson.next_lesson_id !== null && (
            <Link
              to="/learn/lessons/$lessonId"
              params={{ lessonId: String(lesson.next_lesson_id) }}
              className="budget-primary"
            >
              Next lesson →
            </Link>
          )}
          {attempt.passed && lesson.next_lesson_id === null && (
            <Link
              to="/learn/modules/$moduleId"
              params={{ moduleId: String(lesson.module_id) }}
              className="budget-primary"
            >
              Back to the module
            </Link>
          )}
          <Link
            to="/learn/lessons/$lessonId"
            params={{ lessonId: String(lesson.id) }}
            className="budget-secondary"
          >
            Back to the lesson
          </Link>
        </div>
      </section>
    </>
  )
}
