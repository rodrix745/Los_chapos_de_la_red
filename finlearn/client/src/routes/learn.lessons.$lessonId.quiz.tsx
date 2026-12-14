import { createFileRoute, redirect } from "@tanstack/react-router"
import { QuizPage } from "../modules/learn/QuizPage"
import { isAuthenticated } from "../auth"

export const Route = createFileRoute("/learn/lessons/$lessonId/quiz")({
  beforeLoad: () => {
    if (!isAuthenticated()) {
      throw redirect({ to: "/login" })
    }
  },
  component: QuizPage,
})
