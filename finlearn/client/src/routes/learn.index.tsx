import { createFileRoute, redirect } from "@tanstack/react-router"
import { LearnPage } from "../modules/learn/LearnPage"
import { isAuthenticated } from "../auth"

export const Route = createFileRoute("/learn/")({
  beforeLoad: () => {
    if (!isAuthenticated()) {
      throw redirect({ to: "/login" })
    }
  },
  component: LearnPage,
})
