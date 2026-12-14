// Budgets model: data access and budget/distribution rules. No HTTP here.
import { and, asc, desc, eq, inArray } from 'drizzle-orm'
import { db } from '../../../settings/db.js'
import { ApiError } from '../../../middleware/errors.js'
import {
  distributionRules,
  expenseCategories,
  budgets,
  budgetFixedExpenses,
  budgetAiExplanations,
} from '../schema.js'

const BUCKETS = ['NEEDS', 'WANTS', 'SAVINGS']

function roundCop(value) {
  return Math.round(value * 100) / 100
}

// GET /api/v1/distribution-rules (BR-16, BR-33): published rules only,
// and only those that sum to 100%.
export async function listPublishedRules() {
  const rows = await db
    .select()
    .from(distributionRules)
    .where(eq(distributionRules.status, 'PUBLISHED'))
    .orderBy(asc(distributionRules.id))

  return rows.filter((r) => r.needsPct + r.wantsPct + r.savingsPct === 100)
}

// GET /api/v1/expense-categories (BR-18)
export async function listExpenseCategories() {
  return db
    .select({
      id: expenseCategories.id,
      name: expenseCategories.name,
      bucket: expenseCategories.bucket,
    })
    .from(expenseCategories)
    .orderBy(asc(expenseCategories.id))
}

// BR-33 & BR-16: the rule must exist and be PUBLISHED.
export async function findPublishedRuleById(id) {
  const [rule] = await db
    .select()
    .from(distributionRules)
    .where(and(eq(distributionRules.id, id), eq(distributionRules.status, 'PUBLISHED')))
  return rule
}

// POST /api/v1/budgets (BR-14, BR-16, BR-18, BR-19, BR-23): validates amounts,
// rule and categories; computes the persisted breakdown and deficit alerts;
// inserts budget + fixed expenses in one transaction.
export async function createBudget(userId, data) {
  const {
    month,
    monthly_income_cop: monthlyIncomeCop,
    distribution_rule_id: ruleId,
    savings_goal_cop: rawSavingsGoal,
    fixed_expenses: fixedExpenses,
  } = data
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
  const rule = await findPublishedRuleById(ruleId)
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

  const budget = await db.transaction(async (tx) => {
    const [inserted] = await tx
      .insert(budgets)
      .values({
        userId,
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

  return { budget, rule }
}

// GET /api/v1/budgets (BR-22)
export async function listUserBudgets(userId, { limit, offset }) {
  return db
    .select({
      budget: budgets,
      rule: distributionRules,
    })
    .from(budgets)
    .innerJoin(distributionRules, eq(budgets.distributionRuleId, distributionRules.id))
    .where(eq(budgets.userId, userId))
    .orderBy(desc(budgets.createdAt), desc(budgets.id))
    .limit(limit)
    .offset(offset)
}

// GET /api/v1/budgets/:budgetId (BR-22). Returns the joined row or undefined.
export async function findBudgetWithRuleById(budgetId) {
  const [row] = await db
    .select({
      budget: budgets,
      rule: distributionRules,
    })
    .from(budgets)
    .innerJoin(distributionRules, eq(budgets.distributionRuleId, distributionRules.id))
    .where(eq(budgets.id, budgetId))
  return row
}

// GET stored AI explanation for a budget, if any.
export async function findBudgetAiExplanation(budgetId) {
  const [existing] = await db
    .select()
    .from(budgetAiExplanations)
    .where(eq(budgetAiExplanations.budgetId, budgetId))
  return existing
}

// Upserts the latest AI explanation for a budget (one row per budget).
export async function saveBudgetAiExplanation(budgetId, generated) {
  const now = new Date()
  const [saved] = await db
    .insert(budgetAiExplanations)
    .values({
      budgetId,
      source: generated.source,
      fallbackUsed: generated.fallbackUsed,
      summary: generated.summary,
      recommendationsJson: generated.recommendations,
      generatedAt: now,
    })
    .onConflictDoUpdate({
      target: budgetAiExplanations.budgetId,
      set: {
        source: generated.source,
        fallbackUsed: generated.fallbackUsed,
        summary: generated.summary,
        recommendationsJson: generated.recommendations,
        generatedAt: now,
      },
    })
    .returning()
  return saved
}

// Validates admin rule percentages (BR-16).
export function validatePercentages({ needs_pct, wants_pct, savings_pct }) {
  if (
    needs_pct < 0 ||
    needs_pct > 100 ||
    wants_pct < 0 ||
    wants_pct > 100 ||
    savings_pct < 0 ||
    savings_pct > 100
  ) {
    throw new ApiError(422, 'Percentages must be between 0 and 100')
  }
  if (needs_pct + wants_pct + savings_pct !== 100) {
    throw new ApiError(422, 'Distribution rule percentages must sum to 100% (BR-16)')
  }
}

// POST /api/v1/admin/distribution-rules (BR-16, BR-33)
export async function createDistributionRule(data) {
  validatePercentages(data)
  const [created] = await db
    .insert(distributionRules)
    .values({
      name: data.name,
      needsPct: data.needs_pct,
      wantsPct: data.wants_pct,
      savingsPct: data.savings_pct,
      status: 'PUBLISHED',
    })
    .returning()
  return created
}

// PUT /api/v1/admin/distribution-rules/:id (BR-16, BR-33). Row or undefined.
export async function updateDistributionRule(id, data) {
  validatePercentages(data)
  const [updated] = await db
    .update(distributionRules)
    .set({
      name: data.name,
      needsPct: data.needs_pct,
      wantsPct: data.wants_pct,
      savingsPct: data.savings_pct,
    })
    .where(eq(distributionRules.id, id))
    .returning()
  return updated
}

// DELETE /api/v1/admin/distribution-rules/:id (RF-17)
export async function deleteDistributionRule(id) {
  const [existing] = await db
    .select({ id: distributionRules.id })
    .from(distributionRules)
    .where(eq(distributionRules.id, id))

  if (!existing) {
    throw new ApiError(404, 'Distribution rule not found')
  }

  const [inUse] = await db
    .select({ id: budgets.id })
    .from(budgets)
    .where(eq(budgets.distributionRuleId, id))
    .limit(1)

  if (inUse) {
    throw new ApiError(409, 'Distribution rule is in use by existing budgets (RF-17)')
  }

  try {
    await db.delete(distributionRules).where(eq(distributionRules.id, id))
  } catch (err) {
    if (err.code === '23503' || err.cause?.code === '23503') {
      throw new ApiError(409, 'Distribution rule is in use by existing budgets (RF-17)')
    }
    throw err
  }
}
