import { z } from 'zod'
import { and, asc, desc, eq, inArray } from 'drizzle-orm'
import { db } from '../../settings/db.js'
import { ApiError } from '../../middleware/errors.js'
import { fieldErrors } from '../users/field-errors.js'
import {
  distributionRules,
  expenseCategories,
  budgets,
  budgetFixedExpenses,
} from './schema.js'

const BUCKETS = ['NEEDS', 'WANTS', 'SAVINGS']

function parsePositiveInt(raw, label) {
  if (!/^\d+$/.test(String(raw)) || Number(raw) <= 0) {
    throw new ApiError(400, `Invalid ${label}`)
  }
  return Number(raw)
}

function roundCop(value) {
  return Math.round(value * 100) / 100
}

function formatRule(rule) {
  return {
    id: rule.id,
    name: rule.name,
    needs_pct: rule.needsPct,
    wants_pct: rule.wantsPct,
    savings_pct: rule.savingsPct,
  }
}

function formatBudgetResponse(budgetRow, ruleRow) {
  return {
    budget_id: budgetRow.id,
    month: budgetRow.month,
    monthly_income_cop: budgetRow.monthlyIncomeCop,
    rule_applied: formatRule(ruleRow),
    savings_goal_cop: budgetRow.savingsGoalCop ?? null,
    total_fixed_expenses_cop: budgetRow.totalFixedExpensesCop,
    has_deficit: budgetRow.hasDeficit,
    deficit_alerts: budgetRow.deficitAlertsJson,
    breakdown: budgetRow.breakdownJson,
    created_at: budgetRow.createdAt.toISOString(),
  }
}

// GET /api/v1/distribution-rules (BR-16, BR-33)
export async function listDistributionRules(req, res) {
  const rows = await db
    .select()
    .from(distributionRules)
    .where(eq(distributionRules.status, 'PUBLISHED'))
    .orderBy(asc(distributionRules.id))

  const validRules = rows
    .filter((r) => r.needsPct + r.wantsPct + r.savingsPct === 100)
    .map(formatRule)

  return res.status(200).json(validRules)
}

// GET /api/v1/expense-categories (BR-18)
export async function listExpenseCategories(req, res) {
  const rows = await db
    .select({
      id: expenseCategories.id,
      name: expenseCategories.name,
      bucket: expenseCategories.bucket,
    })
    .from(expenseCategories)
    .orderBy(asc(expenseCategories.id))

  return res.status(200).json(rows)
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

  const {
    month,
    monthly_income_cop: monthlyIncomeCop,
    distribution_rule_id: ruleId,
    savings_goal_cop: rawSavingsGoal,
    fixed_expenses: fixedExpenses,
  } = parsed.data
  const savingsGoalCop = rawSavingsGoal ?? null

  // BR-14: Negative amounts are rejected with 422
  if (
    monthlyIncomeCop < 0 ||
    (savingsGoalCop !== null && savingsGoalCop < 0) ||
    fixedExpenses.some((item) => item.amount_cop < 0)
  ) {
    throw new ApiError(422, 'Monetary amounts in COP cannot be negative (BR-14)')
  }

  // BR-33 & BR-16: Rule must exist, be PUBLISHED, and sum to 100%
  const [rule] = await db
    .select()
    .from(distributionRules)
    .where(and(eq(distributionRules.id, ruleId), eq(distributionRules.status, 'PUBLISHED')))

  if (!rule) {
    throw new ApiError(404, 'Distribution rule not found')
  }
  if (rule.needsPct + rule.wantsPct + rule.savingsPct !== 100) {
    throw new ApiError(422, 'Distribution rule percentages must sum to 100% (BR-16)')
  }

  // BR-18: Validate categories
  const uniqueCategoryIds = [...new Set(fixedExpenses.map((e) => e.category_id))]
  const categories =
    uniqueCategoryIds.length > 0
      ? await db
          .select()
          .from(expenseCategories)
          .where(inArray(expenseCategories.id, uniqueCategoryIds))
      : []

  if (categories.length !== uniqueCategoryIds.length) {
    throw new ApiError(404, 'One or more expense categories do not exist')
  }

  const categoryById = new Map(categories.map((c) => [c.id, c]))
  const spentByBucket = { NEEDS: 0, WANTS: 0, SAVINGS: 0 }
  let totalFixedExpensesCop = 0

  for (const item of fixedExpenses) {
    const category = categoryById.get(item.category_id)
    spentByBucket[category.bucket] = roundCop(spentByBucket[category.bucket] + item.amount_cop)
    totalFixedExpensesCop = roundCop(totalFixedExpensesCop + item.amount_cop)
  }

  const pctByBucket = {
    NEEDS: rule.needsPct,
    WANTS: rule.wantsPct,
    SAVINGS: rule.savingsPct,
  }

  const breakdown = []
  const deficitAlerts = []

  for (const bucket of BUCKETS) {
    const percentage = pctByBucket[bucket]
    const allocatedCop = roundCop((monthlyIncomeCop * percentage) / 100)
    const spentCop = spentByBucket[bucket]
    const remainingCop = roundCop(allocatedCop - spentCop)

    breakdown.push({
      bucket,
      percentage,
      allocated_cop: allocatedCop,
      remaining_cop: remainingCop,
    })

    const effectiveCommitted =
      bucket === 'SAVINGS' && savingsGoalCop !== null
        ? roundCop(spentCop + savingsGoalCop)
        : spentCop

    if (effectiveCommitted > allocatedCop) {
      const differenceCop = roundCop(effectiveCommitted - allocatedCop)
      deficitAlerts.push({
        bucket,
        allocated_cop: allocatedCop,
        spent_cop: effectiveCommitted,
        difference_cop: differenceCop,
        message: `El rubro ${bucket} excede lo asignado por ${differenceCop} COP`,
      })
    }
  }

  const hasDeficit = deficitAlerts.length > 0 || totalFixedExpensesCop > monthlyIncomeCop

  const createdBudget = await db.transaction(async (tx) => {
    const [inserted] = await tx
      .insert(budgets)
      .values({
        userId: req.user.id,
        month,
        monthlyIncomeCop,
        distributionRuleId: rule.id,
        savingsGoalCop,
        totalFixedExpensesCop,
        hasDeficit,
        deficitAlertsJson: deficitAlerts,
        breakdownJson: breakdown,
      })
      .returning()

    if (fixedExpenses.length > 0) {
      await tx.insert(budgetFixedExpenses).values(
        fixedExpenses.map((item) => ({
          budgetId: inserted.id,
          categoryId: item.category_id,
          name: item.name,
          amountCop: item.amount_cop,
        })),
      )
    }

    return inserted
  })

  return res.status(201).json(formatBudgetResponse(createdBudget, rule))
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

  const rows = await db
    .select({
      budget: budgets,
      rule: distributionRules,
    })
    .from(budgets)
    .innerJoin(distributionRules, eq(budgets.distributionRuleId, distributionRules.id))
    .where(eq(budgets.userId, req.user.id))
    .orderBy(desc(budgets.createdAt), desc(budgets.id))
    .limit(limit)
    .offset(offset)

  return res.status(200).json(rows.map((r) => formatBudgetResponse(r.budget, r.rule)))
}

// GET /api/v1/budgets/:budgetId (BR-22)
export async function getBudgetDetail(req, res) {
  const budgetId = parsePositiveInt(req.params.budgetId, 'budgetId')

  const [row] = await db
    .select({
      budget: budgets,
      rule: distributionRules,
    })
    .from(budgets)
    .innerJoin(distributionRules, eq(budgets.distributionRuleId, distributionRules.id))
    .where(eq(budgets.id, budgetId))

  if (!row) {
    throw new ApiError(404, 'Budget not found')
  }
  if (row.budget.userId !== req.user.id) {
    throw new ApiError(403, 'You do not have access to this budget')
  }

  return res.status(200).json(formatBudgetResponse(row.budget, row.rule))
}
