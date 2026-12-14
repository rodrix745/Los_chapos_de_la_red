import type { ReactNode } from "react"
import { BUCKET_LABELS, formatCop } from "../models/format"
import type { BudgetSummary } from "../models/summarize-budget"
import type { Bucket } from "../services/budget-service"
import { BudgetDistributionChart, type BudgetAllocation } from "./BudgetDistributionChart"

const paintBuckets: Record<Bucket, BudgetAllocation["bucket"]> = {
  NEEDS: "needs",
  WANTS: "wants",
  SAVINGS: "savings",
}

type BudgetResultProps = {
  budget: BudgetSummary
  saved: boolean
  saving: boolean
  saveError: string | null
  onEdit: () => void
  onSave: () => void
  children?: ReactNode
}

export function BudgetResult({ budget, saved, saving, saveError, onEdit, onSave, children }: BudgetResultProps) {
  const rule = budget.rule_applied
  const allocations = budget.breakdown.map(({ bucket, percentage }) => ({
    bucket: paintBuckets[bucket],
    label: BUCKET_LABELS[bucket],
    percentage,
  }))

  return (
    <div className="budget-preview">
      <p className="auth-eyebrow">My budget</p>
      <h1 className="budget-preview__title">This is how your month is distributed.</h1>
      <p className="budget-preview__subtitle">
        Monthly income {formatCop(budget.monthly_income_cop)} · {rule.needs_pct} / {rule.wants_pct} / {rule.savings_pct}
      </p>
      <div className="budget-preview__layout">
        <section className="budget-preview__card" aria-label="Budget allocation">
          <BudgetDistributionChart allocations={allocations} language="en" />
          <div className="budget-preview__mascot">
            <div className="finlearn-mascot mascot-flight" aria-hidden="true" />
            <p>Your plan has a direction.</p>
          </div>
        </section>

        <section className="budget-preview__card" aria-labelledby="budget-result-title">
          <h2 id="budget-result-title" className="budget-preview__card-title">A look at each category</h2>
          <ul>
            {budget.breakdown.map((item) => {
              const spent = Math.max(0, item.allocated_cop - item.remaining_cop)
              const goal = item.bucket === "SAVINGS" ? budget.savings_goal_cop : null
              const remaining = item.remaining_cop - (goal ?? 0)
              return (
                <li key={item.bucket} className="budget-preview__category">
                  <div className="budget-preview__category-header">
                    <h3>{BUCKET_LABELS[item.bucket]} · {item.percentage}%</h3>
                    <strong>{formatCop(item.allocated_cop)}</strong>
                  </div>
                  <div className="budget-preview__allocation" aria-hidden="true">
                    <span
                      className="fl-progress budget-allocation-paint"
                      data-bucket={paintBuckets[item.bucket]}
                      style={{ clipPath: `inset(0 ${100 - item.percentage}% 0 0 round 999px)` }}
                    />
                  </div>
                  <p className="budget-preview__category-description">
                    Fixed expenses {formatCop(spent)}
                    {goal !== null && <> · Goal {formatCop(goal)}</>}
                    {" · "}{remaining < 0 ? "Over by" : "Available"} {formatCop(Math.abs(remaining))}
                  </p>
                </li>
              )
            })}
          </ul>
          {budget.has_deficit ? (
            <div className="budget-status is-deficit" role="alert">
              <strong>Your plan is not balanced.</strong>
              <ul>
                {budget.deficit_alerts.map((alert) => (
                  <li key={alert.bucket}>{BUCKET_LABELS[alert.bucket]} is over by {formatCop(alert.difference_cop)}.</li>
                ))}
                {budget.total_fixed_expenses_cop > budget.monthly_income_cop && (
                  <li>Your fixed expenses exceed your income.</li>
                )}
              </ul>
            </div>
          ) : (
            <div className="budget-preview__banner budget-allocation-paint" data-bucket="savings">
              <p>✓ Your plan covers the fixed expenses you entered.</p>
            </div>
          )}
          {saveError && <p className="auth-form-error" role="alert">{saveError}</p>}
          <div className="budget-preview__actions">
            <button type="button" className="budget-primary" disabled={saved || saving} onClick={onSave}>
              {saved ? "✓ Plan saved" : saving ? "Saving…" : "Save my plan"}
            </button>
            <button type="button" className="budget-secondary" disabled={saving} onClick={onEdit}>
              {saved ? "Create another plan" : "Edit details"}
            </button>
          </div>
          {children && <div className="budget-preview__ai">{children}</div>}
          <p className="budget-preview__disclaimer">Educational simulation. Amounts do not represent real money movements.</p>
        </section>
      </div>
    </div>
  )
}
