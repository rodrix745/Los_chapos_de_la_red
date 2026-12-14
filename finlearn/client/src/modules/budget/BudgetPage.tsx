import { useEffect, useState } from "react"
import { useNavigate, useSearch } from "@tanstack/react-router"
import { AppHeader } from "../../components/AppHeader"
import { AiExplanationPanel } from "./components/AiExplanationPanel"
import { BudgetForm } from "./components/BudgetForm"
import { BudgetResult } from "./components/BudgetResult"
import { formatCop } from "./models/format"
import {
  getBudget,
  listDistributionRules,
  listExpenseCategories,
  type Budget,
  type DistributionRule,
  type ExpenseCategory,
} from "./services/budget-service"

type Catalog = { rules: DistributionRule[]; categories: ExpenseCategory[] }

export function BudgetPage() {
  const { budgetId } = useSearch({ from: "/budget" })
  const navigate = useNavigate()
  const [catalog, setCatalog] = useState<Catalog | null>(null)
  const [budget, setBudget] = useState<Budget | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    Promise.all([listDistributionRules(controller.signal), listExpenseCategories(controller.signal)])
      .then(([rules, categories]) => setCatalog({ rules, categories }))
      .catch(() => {
        if (!controller.signal.aborted) setLoadError("We could not load the budget options. Refresh to try again.")
      })
    return () => controller.abort()
  }, [])

  // ?budgetId=… keeps the calculated plan on screen after a refresh.
  useEffect(() => {
    if (budgetId === undefined) return
    const controller = new AbortController()
    getBudget(budgetId, controller.signal)
      .then(setBudget)
      .catch(() => {
        if (!controller.signal.aborted) setLoadError("We could not load that budget.")
      })
    return () => controller.abort()
  }, [budgetId])

  const shownBudget = budgetId !== undefined && budget?.budget_id === budgetId ? budget : null

  function handleCreated(created: Budget) {
    setBudget(created)
    void navigate({ to: "/budget", search: { budgetId: created.budget_id } })
  }

  function handleEdit() {
    setBudget(null)
    void navigate({ to: "/budget", search: {} })
  }

  return (
    <div className="app-page">
      <AppHeader />
      <main className="budget-page">
        <p className="auth-eyebrow">My budget</p>
        {shownBudget ? (
          <>
            <h1 className="budget-title">This is how your month is distributed.</h1>
            <p className="budget-lead">
              Monthly income: {formatCop(shownBudget.monthly_income_cop)} · Rule {shownBudget.rule_applied.name}
            </p>
            <div className="budget-layout">
              <BudgetResult budget={shownBudget} onEdit={handleEdit} />
              <AiExplanationPanel key={shownBudget.budget_id} budgetId={shownBudget.budget_id} />
            </div>
          </>
        ) : (
          <>
            <h1 className="budget-title">Your income, with a plan.</h1>
            <p className="budget-lead">Enter your data and choose how to distribute it. All values are in Colombian pesos.</p>
            {loadError && <p className="auth-form-error" role="alert">{loadError}</p>}
            {!loadError && budgetId !== undefined && <p className="budget-meta">Loading your budget…</p>}
            {!loadError && budgetId === undefined && !catalog && <p className="budget-meta">Loading…</p>}
            {catalog && budgetId === undefined && (
              catalog.rules.length === 0 ? (
                <p className="auth-form-error" role="alert">There are no published distribution rules yet. Ask an administrator to publish one.</p>
              ) : (
                <div className="budget-layout">
                  <BudgetForm rules={catalog.rules} categories={catalog.categories} onCreated={handleCreated} />
                  <aside className="budget-aside" aria-label="About budgets">
                    <div className="budget-aside-copy">
                      <h2>Your financial map</h2>
                      <p>Creating a budget is deciding what you want your money to do.</p>
                    </div>
                    <div className="finlearn-mascot mascot-flight" aria-hidden="true" />
                  </aside>
                </div>
              )
            )}
          </>
        )}
      </main>
    </div>
  )
}
