import type { Budget, BudgetInput, Bucket, DistributionRule, ExpenseCategory } from "../services/budget-service"

export type BudgetSummary = Omit<Budget, "budget_id" | "created_at">

export function summarizeBudget(input: BudgetInput, rule: DistributionRule, categories: ExpenseCategory[]): BudgetSummary {
  const round = (value: number) => Math.round(value * 100) / 100
  const categoryBuckets = new Map(categories.map(({ id, bucket }) => [id, bucket]))
  const spent = { NEEDS: 0, WANTS: 0, SAVINGS: 0 }
  let total = 0

  for (const expense of input.fixed_expenses) {
    const bucket = categoryBuckets.get(expense.category_id)
    if (bucket) spent[bucket] = round(spent[bucket] + expense.amount_cop)
    total = round(total + expense.amount_cop)
  }

  const percentages: Record<Bucket, number> = { NEEDS: rule.needs_pct, WANTS: rule.wants_pct, SAVINGS: rule.savings_pct }
  const buckets: Bucket[] = ["NEEDS", "WANTS", "SAVINGS"]
  const breakdown = buckets.map((bucket) => {
    const percentage = percentages[bucket]
    const allocated = round(input.monthly_income_cop * percentage / 100)
    return { bucket, percentage, allocated_cop: allocated, remaining_cop: round(allocated - spent[bucket]) }
  })
  const deficit_alerts = breakdown.flatMap(({ bucket, allocated_cop }) => {
    const committed = round(spent[bucket] + (bucket === "SAVINGS" ? input.savings_goal_cop ?? 0 : 0))
    return committed > allocated_cop
      ? [{ bucket, allocated_cop, spent_cop: committed, difference_cop: round(committed - allocated_cop) }]
      : []
  })

  return {
    month: input.month,
    monthly_income_cop: input.monthly_income_cop,
    rule_applied: rule,
    savings_goal_cop: input.savings_goal_cop,
    total_fixed_expenses_cop: total,
    has_deficit: deficit_alerts.length > 0 || total > input.monthly_income_cop,
    deficit_alerts,
    breakdown,
  }
}
