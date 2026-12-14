import { createFileRoute, redirect } from "@tanstack/react-router"
import { AdminPage } from "../modules/admin/AdminPage"
import { isAuthenticated } from "../auth"

export const Route = createFileRoute("/admin")({
  beforeLoad: () => {
    if (!isAuthenticated()) {
      throw redirect({ to: "/login" })
    }
  },
  component: AdminPage,
})
