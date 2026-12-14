import { BUCKET_LABELS, formatCop } from "../models/format"
import type { Budget } from "../services/budget-service"

type BudgetResultProps = {
  budget: Budget
  onEdit: () => void
}

export function BudgetResult({ budget, onEdit }: BudgetResultProps) {
  const rule = budget.rule_applied

  return (
    <section className="budget-card" aria-labelledby="budget-result-title">
      <h2 id="budget-result-title" className="budget-card-title">A look at each category</h2>
      <p className="budget-meta">
        {budget.month} · Income {formatCop(budget.monthly_income_cop)} · Rule {rule.needs_pct} / {rule.wants_pct} / {rule.savings_pct}
      </p>

      <ul className="budget-buckets">
        {budget.breakdown.map((item) => {
          const spent = Math.max(0, item.allocated_cop - item.remaining_cop)
          const usedPct = item.allocated_cop > 0 ? Math.min(100, (spent / item.allocated_cop) * 100) : spent > 0 ? 100 : 0
          const over = item.remaining_cop < 0
          return (
            <li key={item.bucket} className="budget-bucket">
              <div className="budget-bucket-head">
                <span>{BUCKET_LABELS[item.bucket]} · {item.percentage}%</span>
                <strong>{formatCop(item.allocated_cop)}</strong>
              </div>
              <div
                className={`budget-bar budget-bar-${item.bucket.toLowerCase()} ${over ? "is-over" : ""}`}
                role="progressbar"
                aria-label={`${BUCKET_LABELS[item.bucket]} used`}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(usedPct)}
              >
                <span style={{ width: `${usedPct}%` }} />
              </div>
              <p className="budget-bucket-foot">
                Fixed expenses {formatCop(spent)} · {over ? "Over by" : "Available"} {formatCop(Math.abs(item.remaining_cop))}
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
              <li key={alert.bucket}>
                {BUCKET_LABELS[alert.bucket]}: you committed {formatCop(alert.spent_cop)} but only {formatCop(alert.allocated_cop)} is assigned (over by {formatCop(alert.difference_cop)}).
              </li>
            ))}
            {budget.total_fixed_expenses_cop > budget.monthly_income_cop && (
              <li>Your fixed expenses ({formatCop(budget.total_fixed_expenses_cop)}) exceed your income.</li>
            )}
          </ul>
        </div>
      ) : (
        <div className="budget-status">✓ Your plan covers the fixed expenses you entered.</div>
      )}

      <div className="budget-actions">
        <button type="button" className="budget-secondary" onClick={onEdit}>Create another plan</button>
      </div>
      <p className="budget-disclaimer">Educational simulation. Amounts do not represent real money movements.</p>
    </section>
  )
}
