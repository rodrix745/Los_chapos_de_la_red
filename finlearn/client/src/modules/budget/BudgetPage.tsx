import { useEffect, useState } from "react"
import { Link, useNavigate, useSearch } from "@tanstack/react-router"
import { isApiError } from "../../api"
import { AppHeader } from "../../components/AppHeader"
import { AiExplanationPanel } from "./components/AiExplanationPanel"
import { BudgetForm } from "./components/BudgetForm"
import { BudgetResult } from "./components/BudgetResult"
import "./components/budget-preview.css"
import { formatCop } from "./models/format"
import { summarizeBudget, type BudgetSummary } from "./models/summarize-budget"
import {
  createBudget, getBudget, listBudgets, listDistributionRules, listExpenseCategories,
  type Budget, type BudgetInput, type DistributionRule, type ExpenseCategory,
} from "./services/budget-service"

type Catalog = { rules: DistributionRule[]; categories: ExpenseCategory[] }
type Draft = { input: BudgetInput; summary: BudgetSummary }

export function BudgetPage() {
  const { budgetId } = useSearch({ from: "/budget" })
  const navigate = useNavigate()
  const [catalog, setCatalog] = useState<Catalog | null>(null)
  const [history, setHistory] = useState<Budget[]>([])
  const [draft, setDraft] = useState<Draft | null>(null)
  const [budget, setBudget] = useState<Budget | null>(null)
  const [catalogError, setCatalogError] = useState<string | null>(null)
  const [unavailableId, setUnavailableId] = useState<number | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    Promise.all([listDistributionRules(controller.signal), listExpenseCategories(controller.signal)])
      .then(([rules, categories]) => setCatalog({ rules, categories }))
      .catch(() => {
        if (!controller.signal.aborted) setCatalogError("We could not load the budget options. Refresh to try again.")
      })
    listBudgets(controller.signal).then(setHistory).catch(() => {})
    return () => controller.abort()
  }, [])

  const savedBudget = budgetId !== undefined && budget?.budget_id === budgetId ? budget : null
  useEffect(() => {
    if (budgetId === undefined || savedBudget) return
    const controller = new AbortController()
    getBudget(budgetId, controller.signal)
      .then(setBudget)
      .catch(() => {
        if (!controller.signal.aborted) setUnavailableId(budgetId)
      })
    return () => controller.abort()
  }, [budgetId, savedBudget])

  const summary = savedBudget ?? (budgetId === undefined ? draft?.summary : undefined)

  function handlePreview(input: BudgetInput, rule: DistributionRule) {
    if (!catalog) return
    setSaveError(null)
    setDraft({ input, summary: summarizeBudget(input, rule, catalog.categories) })
  }

  async function handleSave() {
    if (!draft || saving) return
    setSaving(true)
    setSaveError(null)
    try {
      const created = await createBudget(draft.input)
      setBudget(created)
      setHistory((current) => [created, ...current.filter(({ budget_id }) => budget_id !== created.budget_id)])
      await navigate({ to: "/budget", search: { budgetId: created.budget_id } })
      setDraft(null)
    } catch (error) {
      setSaveError(isApiError(error) && error.data.message ? error.data.message : "We could not save your plan. Please try again.")
    } finally {
      setSaving(false)
    }
  }

  function handleEdit() {
    setSaveError(null)
    setDraft(null)
    if (budgetId !== undefined) void navigate({ to: "/budget", search: {} })
  }

  return (
    <div className="app-page">
      <AppHeader />
      <main className={summary ? "budget-page budget-page--result" : "budget-page"}>
        {summary && (
          <BudgetResult budget={summary} saved={Boolean(savedBudget)} saving={saving} saveError={saveError} onSave={handleSave} onEdit={handleEdit}>
            {savedBudget && <AiExplanationPanel key={savedBudget.budget_id} budgetId={savedBudget.budget_id} />}
          </BudgetResult>
        )}

        {budgetId !== undefined && !summary && (
          unavailableId === budgetId
            ? <p className="auth-form-error" role="alert">We could not load that budget. <Link to="/budget" search={{}}>Back to budgets</Link></p>
            : <p className="budget-meta" role="status">Loading your budget…</p>
        )}

        <div hidden={Boolean(summary) || budgetId !== undefined}>
          <p className="auth-eyebrow">My budget</p>
          <h1 className="budget-title">Your income, with a plan.</h1>
          <p className="budget-lead">Enter your data and choose how to distribute it. All values are in Colombian pesos.</p>
          {catalogError && <p className="auth-form-error" role="alert">{catalogError}</p>}
          {!catalogError && !catalog && <p className="budget-meta" role="status">Loading…</p>}
          {catalog && (catalog.rules.length === 0 ? (
            <p className="auth-form-error" role="alert">There are no published distribution rules yet. Ask an administrator to publish one.</p>
          ) : (
            <div className="budget-layout">
              <BudgetForm rules={catalog.rules} categories={catalog.categories} onPreview={handlePreview} />
              <div className="grid gap-5">
                <aside className="budget-aside" aria-label="About budgets">
                  <span className="fl-paint-texture" data-paint="ocean" aria-hidden="true" />
                  <div className="budget-aside-copy relative">
                    <h2>Your financial map</h2>
                    <p>Creating a budget is deciding what you want your money to do.</p>
                  </div>
                  <div className="finlearn-mascot mascot-flight relative" aria-hidden="true" />
                </aside>
                {history.length > 0 && (
                  <section className="budget-card" aria-labelledby="budget-history-title">
                    <h2 id="budget-history-title" className="budget-card-title">Saved plans</h2>
                    <ul className="grid gap-3">
                      {history.map((entry) => (
                        <li key={entry.budget_id}>
                          <Link className="learn-link" to="/budget" search={{ budgetId: entry.budget_id }}>
                            {entry.month} · {formatCop(entry.monthly_income_cop)}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
              </div>
            </div>
          ))}
        </div>
      </main>
    </div>
  )
}
