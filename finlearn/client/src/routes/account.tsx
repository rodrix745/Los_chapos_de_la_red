import { createFileRoute, redirect } from "@tanstack/react-router"
import { AccountPage } from "../modules/account/AccountPage"
import { isAuthenticated } from "../auth"

export const Route = createFileRoute("/account")({
  beforeLoad: () => {
    if (!isAuthenticated()) {
      throw redirect({ to: "/login" })
    }
  },
  component: AccountPage,
})
