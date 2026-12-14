import { useState, type FormEvent, type ReactNode } from "react"
import { BUCKET_LABELS, currentMonth } from "../models/format"
import {
  type BudgetInput,
  type DistributionRule,
  type ExpenseCategory,
} from "../services/budget-service"

type ExpenseRow = { key: number; categoryId: string; name: string; amount: string }

type BudgetFormProps = {
  rules: DistributionRule[]
  categories: ExpenseCategory[]
  onPreview: (input: BudgetInput, rule: DistributionRule) => void
}

// Empty → null, otherwise a finite non-negative number or NaN (invalid).
function parseAmount(raw: string): number | null {
  const trimmed = raw.trim()
  if (trimmed === "") return null
  const value = Number(trimmed)
  return Number.isFinite(value) && value >= 0 ? value : Number.NaN
}

const NEGATIVE_OR_INVALID = "Enter a positive number in COP, without dots or symbols."

export function BudgetForm({ rules, categories, onPreview }: BudgetFormProps) {
  const [month, setMonth] = useState(currentMonth())
  const [income, setIncome] = useState("")
  const [savingsGoal, setSavingsGoal] = useState("")
  const [ruleId, setRuleId] = useState(rules[0] ? String(rules[0].id) : "")
  const [rows, setRows] = useState<ExpenseRow[]>([
    { key: 1, categoryId: categories[0] ? String(categories[0].id) : "", name: "", amount: "" },
  ])
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})

  const selectedRule = rules.find((rule) => String(rule.id) === ruleId)

  function updateRow(key: number, patch: Partial<ExpenseRow>) {
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)))
  }

  function addRow() {
    setRows((current) => [
      ...current,
      {
        key: Math.max(0, ...current.map((row) => row.key)) + 1,
        categoryId: categories[0] ? String(categories[0].id) : "",
        name: "",
        amount: "",
      },
    ])
  }

  function removeRow(key: number) {
    setRows((current) => current.filter((row) => row.key !== key))
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    // HU 4.4: reject negative or malformed amounts before calling the server.
    const errors: Record<string, string> = {}
    const incomeValue = parseAmount(income)
    if (incomeValue === null) errors.income = "Enter your net monthly income."
    else if (Number.isNaN(incomeValue)) errors.income = NEGATIVE_OR_INVALID

    const goalValue = parseAmount(savingsGoal)
    if (goalValue !== null && Number.isNaN(goalValue)) errors.savingsGoal = NEGATIVE_OR_INVALID

    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) errors.month = "Choose a valid month."
    if (!selectedRule) errors.rule = "Choose a distribution rule."

    const expenses = rows
      .filter((row) => row.name.trim() !== "" || row.amount.trim() !== "")
      .map((row) => {
        const amount = parseAmount(row.amount)
        if (row.name.trim() === "") errors[`row-${row.key}`] = "Give this expense a name."
        else if (amount === null || Number.isNaN(amount)) errors[`row-${row.key}`] = NEGATIVE_OR_INVALID
        if (!categories.some(({ id }) => String(id) === row.categoryId)) errors[`row-${row.key}`] = "Choose a valid expense category."
        return { category_id: Number(row.categoryId), name: row.name.trim(), amount_cop: amount ?? 0 }
      })

    setFieldErrors(errors)
    if (Object.keys(errors).length > 0 || incomeValue === null || !selectedRule) return

    onPreview({
      month,
      monthly_income_cop: incomeValue,
      distribution_rule_id: selectedRule.id,
      savings_goal_cop: goalValue,
      fixed_expenses: expenses,
    }, selectedRule)
  }

  return (
    <form className="budget-card budget-form" onSubmit={handleSubmit} noValidate>
      <div className="budget-grid-2">
        <Field id="income" label="Net monthly income" error={fieldErrors.income}>
          <input id="income" inputMode="numeric" placeholder="2000000" value={income} onChange={(e) => setIncome(e.target.value)} aria-invalid={fieldErrors.income ? true : undefined} aria-describedby={fieldErrors.income ? "income-error" : undefined} />
        </Field>
        <Field id="month" label="Month" error={fieldErrors.month}>
          <input id="month" type="month" required aria-invalid={Boolean(fieldErrors.month)} aria-describedby={fieldErrors.month ? "month-error" : undefined} value={month} onChange={(e) => setMonth(e.target.value)} />
        </Field>
      </div>

      <fieldset className="budget-expenses">
        <legend>Fixed monthly expenses</legend>
        {rows.map((row, index) => {
          const error = fieldErrors[`row-${row.key}`]
          return (
            <div className="budget-expense-row" key={row.key}>
              <Field id={`category-${row.key}`} label={`Category ${index + 1}`}>
                <select id={`category-${row.key}`} value={row.categoryId} onChange={(e) => updateRow(row.key, { categoryId: e.target.value })}>
                  {categories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name} · {BUCKET_LABELS[category.bucket]}
                    </option>
                  ))}
                </select>
              </Field>
              <Field id={`name-${row.key}`} label="Name">
                <input id={`name-${row.key}`} placeholder="Rent" value={row.name} onChange={(e) => updateRow(row.key, { name: e.target.value })} />
              </Field>
              <Field id={`amount-${row.key}`} label="Amount (COP)" error={error}>
                <input id={`amount-${row.key}`} inputMode="numeric" placeholder="500000" value={row.amount} onChange={(e) => updateRow(row.key, { amount: e.target.value })} aria-invalid={error ? true : undefined} aria-describedby={error ? `amount-${row.key}-error` : undefined} />
              </Field>
              <button type="button" className="budget-icon-button" onClick={() => removeRow(row.key)} aria-label={`Remove expense ${index + 1}`}>
                ×
              </button>
            </div>
          )
        })}
        <button type="button" className="budget-secondary" onClick={addRow}>
          + Add expense
        </button>
      </fieldset>

      <div className="budget-grid-2">
        <Field id="savings-goal" label="Savings goal (optional)" error={fieldErrors.savingsGoal}>
          <input id="savings-goal" inputMode="numeric" placeholder="400000" value={savingsGoal} onChange={(e) => setSavingsGoal(e.target.value)} aria-invalid={fieldErrors.savingsGoal ? true : undefined} aria-describedby={fieldErrors.savingsGoal ? "savings-goal-error" : undefined} />
        </Field>
        <Field id="rule" label="Distribution rule" error={fieldErrors.rule}>
          <select id="rule" value={ruleId} onChange={(e) => setRuleId(e.target.value)}>
            {rules.map((rule) => (
              <option key={rule.id} value={rule.id}>
                {rule.name} ({rule.needs_pct} / {rule.wants_pct} / {rule.savings_pct})
              </option>
            ))}
          </select>
        </Field>
      </div>

      {selectedRule && (
        <div className="budget-paint-banner">
          <div>
            <strong>Needs {selectedRule.needs_pct}% · Wants {selectedRule.wants_pct}% · Savings {selectedRule.savings_pct}%</strong>
            <span>Your fixed expenses count inside their category.</span>
          </div>
        </div>
      )}

      <button type="submit" className="budget-primary">
        Calculate my budget <span aria-hidden="true">→</span>
      </button>
    </form>
  )
}

function Field({ id, label, error, children }: { id: string; label: string; error?: string; children: ReactNode }) {
  return (
    <div className={`budget-field ${error ? "has-error" : ""}`}>
      <label htmlFor={id}>{label}</label>
      {children}
      {error && <p className="auth-field-error" id={`${id}-error`} role="alert">{error}</p>}
    </div>
  )
}
