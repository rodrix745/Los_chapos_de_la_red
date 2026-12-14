import { z } from 'zod'
import { fieldErrors } from '../../users/views/field-errors.js'
import {
  listPublishedRules,
  listExpenseCategories as listExpenseCategoriesRows,
  createBudget as createBudgetWithExpenses,
  listUserBudgets,
  findBudgetWithRuleById,
} from '../models/budgets.js'
import { budgetView, ruleView } from '../views/budgets.js'
import { ApiError } from '../../../middleware/errors.js'

function parsePositiveInt(raw, label) {
  if (!/^\d+$/.test(String(raw)) || Number(raw) <= 0) {
    throw new ApiError(400, `Invalid ${label}`)
  }
  return Number(raw)
}

// GET /api/v1/distribution-rules (BR-16, BR-33)
export async function listDistributionRules(req, res) {
  const rules = await listPublishedRules()
  return res.status(200).json(rules.map(ruleView))
}

// GET /api/v1/expense-categories (BR-18)
export async function listExpenseCategories(req, res) {
  const categories = await listExpenseCategoriesRows()
  return res.status(200).json(categories)
}

const createBudgetSchema = z.object({
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Month must follow YYYY-MM format'),
  monthly_income_cop: z.number().finite(),
  distribution_rule_id: z.number().int().positive(),
  savings_goal_cop: z.number().finite().nullable().optional(),
  fixed_expenses: z.array(
    z.object({
      category_id: z.number().int().positive(),
      name: z.string().trim().min(1),
      amount_cop: z.number().finite(),
    }),
  ),
})

// POST /api/v1/budgets (BR-14, BR-16, BR-18, BR-19, BR-23)
export async function createBudget(req, res) {
  const parsed = createBudgetSchema.safeParse(req.body)
  if (!parsed.success) {
    return res.status(400).json({ errors: fieldErrors(parsed.error) })
  }

  const { budget, rule } = await createBudgetWithExpenses(req.user.id, parsed.data)
  return res.status(201).json(budgetView(budget, rule))
}

const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
})

// GET /api/v1/budgets (BR-22)
export async function listBudgets(req, res) {
  const parsed = paginationSchema.safeParse(req.query)
  if (!parsed.success) {
    return res.status(400).json({ errors: fieldErrors(parsed.error) })
  }

  const { page, limit } = parsed.data
  const offset = (page - 1) * limit

  const rows = await listUserBudgets(req.user.id, { limit, offset })
  return res.status(200).json(rows.map((r) => budgetView(r.budget, r.rule)))
}

// GET /api/v1/budgets/:budgetId (BR-22)
export async function getBudgetDetail(req, res) {
  const budgetId = parsePositiveInt(req.params.budgetId, 'budgetId')

  const row = await findBudgetWithRuleById(budgetId)
  if (!row) {
    throw new ApiError(404, 'Budget not found')
  }
  if (row.budget.userId !== req.user.id) {
    throw new ApiError(403, 'You do not have access to this budget')
  }

  return res.status(200).json(budgetView(row.budget, row.rule))
}
