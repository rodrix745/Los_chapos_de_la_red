import { z } from 'zod'
import { eq } from 'drizzle-orm'
import { db } from '../../settings/db.js'
import { ApiError } from '../../middleware/errors.js'
import { fieldErrors } from '../users/field-errors.js'
import { budgets, distributionRules, budgetAiExplanations } from './schema.js'
import { generateBudgetAiExplanation } from './ai-service.js'

function parsePositiveInt(raw, label) {
  if (!/^\d+$/.test(String(raw)) || Number(raw) <= 0) {
    throw new ApiError(400, `Invalid ${label}`)
  }
  return Number(raw)
}

function formatAiExplanation(row) {
  return {
    budget_id: row.budgetId,
    source: row.source,
    fallback_used: row.fallbackUsed,
    summary: row.summary,
    recommendations: row.recommendationsJson,
    generated_at: row.generatedAt.toISOString(),
  }
}

async function getOwnedBudgetWithRuleOrThrow(budgetId, userId) {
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
  if (row.budget.userId !== userId) {
    throw new ApiError(403, 'You do not have access to this budget')
  }
  return row
}

const requestExplanationSchema = z.object({
  consent_granted: z.boolean(),
})

// POST /api/v1/budgets/:budgetId/ai-explanation (BR-22, BR-37, BR-40)
export async function createBudgetAiExplanation(req, res) {
  const budgetId = parsePositiveInt(req.params.budgetId, 'budgetId')

  const parsed = requestExplanationSchema.safeParse(req.body)
  if (!parsed.success) {
    return res.status(400).json({ errors: fieldErrors(parsed.error) })
  }
  if (!parsed.data.consent_granted) {
    throw new ApiError(
      422,
      'Explicit user consent is required to generate an AI explanation (BR-37)',
    )
  }

  const { budget, rule } = await getOwnedBudgetWithRuleOrThrow(budgetId, req.user.id)
  const generated = await generateBudgetAiExplanation(budget, rule)
  const now = new Date()

  const [saved] = await db
    .insert(budgetAiExplanations)
    .values({
      budgetId: budget.id,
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

  return res.status(200).json(formatAiExplanation(saved))
}

// GET /api/v1/budgets/:budgetId/ai-explanation (BR-22)
export async function getBudgetAiExplanation(req, res) {
  const budgetId = parsePositiveInt(req.params.budgetId, 'budgetId')
  await getOwnedBudgetWithRuleOrThrow(budgetId, req.user.id)

  const [existing] = await db
    .select()
    .from(budgetAiExplanations)
    .where(eq(budgetAiExplanations.budgetId, budgetId))

  if (!existing) {
    throw new ApiError(404, 'AI explanation not found for this budget')
  }

  return res.status(200).json(formatAiExplanation(existing))
}
