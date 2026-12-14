import { createFileRoute, redirect } from "@tanstack/react-router"
import { LessonPage } from "../modules/learn/LessonPage"
import { isAuthenticated } from "../auth"

export const Route = createFileRoute("/learn/lessons/$lessonId/")({
  beforeLoad: () => {
    if (!isAuthenticated()) {
      throw redirect({ to: "/login" })
    }
  },
  component: LessonPage,
})
