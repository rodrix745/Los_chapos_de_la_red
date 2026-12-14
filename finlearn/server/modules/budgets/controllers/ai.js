import { z } from 'zod'
import { fieldErrors } from '../../users/views/field-errors.js'
import {
  findBudgetWithRuleById,
  findBudgetAiExplanation,
  saveBudgetAiExplanation,
} from '../models/budgets.js'
import { generateBudgetAiExplanation } from '../models/ai-service.js'
import { aiExplanationView } from '../views/budgets.js'
import { ApiError } from '../../../middleware/errors.js'

function parsePositiveInt(raw, label) {
  if (!/^\d+$/.test(String(raw)) || Number(raw) <= 0) {
    throw new ApiError(400, `Invalid ${label}`)
  }
  return Number(raw)
}

async function getOwnedBudgetWithRuleOrThrow(budgetId, userId) {
  const row = await findBudgetWithRuleById(budgetId)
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
  const saved = await saveBudgetAiExplanation(budget.id, generated)

  return res.status(200).json(aiExplanationView(saved))
}

// GET /api/v1/budgets/:budgetId/ai-explanation (BR-22)
export async function getBudgetAiExplanation(req, res) {
  const budgetId = parsePositiveInt(req.params.budgetId, 'budgetId')
  await getOwnedBudgetWithRuleOrThrow(budgetId, req.user.id)

  const existing = await findBudgetAiExplanation(budgetId)
  if (!existing) {
    throw new ApiError(404, 'AI explanation not found for this budget')
  }

  return res.status(200).json(aiExplanationView(existing))
}
