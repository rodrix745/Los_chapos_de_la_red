// Budgets views: shape API responses. No queries, no business rules.
export function ruleView(rule) {
  return {
    id: rule.id,
    name: rule.name,
    needs_pct: rule.needsPct,
    wants_pct: rule.wantsPct,
    savings_pct: rule.savingsPct,
  }
}

export function budgetView(budgetRow, ruleRow) {
  return {
    budget_id: budgetRow.id,
    month: budgetRow.month,
    monthly_income_cop: budgetRow.monthlyIncomeCop,
    rule_applied: ruleView(ruleRow),
    savings_goal_cop: budgetRow.savingsGoalCop ?? null,
    total_fixed_expenses_cop: budgetRow.totalFixedExpensesCop,
    has_deficit: budgetRow.hasDeficit,
    deficit_alerts: budgetRow.deficitAlertsJson,
    breakdown: budgetRow.breakdownJson,
    created_at: budgetRow.createdAt.toISOString(),
  }
}

export function aiExplanationView(row) {
  return {
    budget_id: row.budgetId,
    source: row.source,
    fallback_used: row.fallbackUsed,
    summary: row.summary,
    recommendations: row.recommendationsJson,
    generated_at: row.generatedAt.toISOString(),
  }
}
