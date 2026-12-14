import { createFileRoute, redirect } from "@tanstack/react-router"
import { ModulePage } from "../modules/learn/ModulePage"
import { isAuthenticated } from "../auth"

export const Route = createFileRoute("/learn/modules/$moduleId")({
  beforeLoad: () => {
    if (!isAuthenticated()) {
      throw redirect({ to: "/login" })
    }
  },
  component: ModulePage,
})
