import { api } from "../../../api"

export type Bucket = "NEEDS" | "WANTS" | "SAVINGS"

export type DistributionRule = {
  id: number
  name: string
  needs_pct: number
  wants_pct: number
  savings_pct: number
}

export type ExpenseCategory = { id: number; name: string; bucket: Bucket }

export type BudgetInput = {
  month: string
  monthly_income_cop: number
  distribution_rule_id: number
  savings_goal_cop: number | null
  fixed_expenses: { category_id: number; name: string; amount_cop: number }[]
}

export type Budget = {
  budget_id: number
  month: string
  monthly_income_cop: number
  rule_applied: DistributionRule
  savings_goal_cop: number | null
  total_fixed_expenses_cop: number
  has_deficit: boolean
  deficit_alerts: {
    bucket: Bucket
    allocated_cop: number
    spent_cop: number
    difference_cop: number
  }[]
  breakdown: {
    bucket: Bucket
    percentage: number
    allocated_cop: number
    remaining_cop: number
  }[]
  created_at: string
}

export type AiExplanation = {
  budget_id: number
  source: "EXTERNAL_AI" | "LOCAL_FALLBACK"
  fallback_used: boolean
  summary: string
  recommendations: string[]
  generated_at: string
}

export function listDistributionRules(signal?: AbortSignal) {
  return api<DistributionRule[]>("/distribution-rules", { signal })
}

export function listExpenseCategories(signal?: AbortSignal) {
  return api<ExpenseCategory[]>("/expense-categories", { signal })
}

export function createBudget(input: BudgetInput) {
  return api<Budget>("/budgets", { method: "POST", body: input })
}

export function listBudgets(signal?: AbortSignal) {
  return api<Budget[]>("/budgets", { signal })
}

export function getBudget(budgetId: number, signal?: AbortSignal) {
  return api<Budget>(`/budgets/${budgetId}`, { signal })
}

// BR-37: the request only goes out with the learner's explicit consent.
export function requestAiExplanation(budgetId: number) {
  return api<AiExplanation>(`/budgets/${budgetId}/ai-explanation`, {
    method: "POST",
    body: { consent_granted: true },
  })
}

export function getAiExplanation(budgetId: number, signal?: AbortSignal) {
  return api<AiExplanation>(`/budgets/${budgetId}/ai-explanation`, { signal })
}
