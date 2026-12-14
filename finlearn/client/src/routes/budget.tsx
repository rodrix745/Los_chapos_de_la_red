import { createFileRoute, redirect } from "@tanstack/react-router"
import { BudgetPage } from "../modules/budget/BudgetPage"
import { isAuthenticated } from "../auth"

type BudgetSearch = { budgetId?: number }

export const Route = createFileRoute("/budget")({
  validateSearch: (search: Record<string, unknown>): BudgetSearch => {
    const budgetId = Number(search.budgetId)
    return Number.isInteger(budgetId) && budgetId > 0 ? { budgetId } : {}
  },
  beforeLoad: () => {
    if (!isAuthenticated()) {
      throw redirect({ to: "/login" })
    }
  },
  component: BudgetPage,
})
