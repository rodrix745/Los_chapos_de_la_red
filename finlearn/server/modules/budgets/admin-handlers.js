import { z } from 'zod'
import { eq } from 'drizzle-orm'
import { db } from '../../settings/db.js'
import { ApiError } from '../../middleware/errors.js'
import { fieldErrors } from '../users/field-errors.js'
import { distributionRules, budgets } from './schema.js'

function parsePositiveInt(raw, label) {
  if (!/^\d+$/.test(String(raw)) || Number(raw) <= 0) {
    throw new ApiError(400, `Invalid ${label}`)
  }
  return Number(raw)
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

const distributionRuleSchema = z.object({
  name: z.string().trim().min(1),
  needs_pct: z.number().int(),
  wants_pct: z.number().int(),
  savings_pct: z.number().int(),
})

function validatePercentages({ needs_pct, wants_pct, savings_pct }) {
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
export async function createDistributionRule(req, res) {
  const parsed = distributionRuleSchema.safeParse(req.body)
  if (!parsed.success) {
    return res.status(400).json({ errors: fieldErrors(parsed.error) })
  }
  validatePercentages(parsed.data)

  const [created] = await db
    .insert(distributionRules)
    .values({
      name: parsed.data.name,
      needsPct: parsed.data.needs_pct,
      wantsPct: parsed.data.wants_pct,
      savingsPct: parsed.data.savings_pct,
      status: 'PUBLISHED',
    })
    .returning()

  return res.status(201).json(formatRule(created))
}

// PUT /api/v1/admin/distribution-rules/:id (BR-16, BR-33)
export async function updateDistributionRule(req, res) {
  const id = parsePositiveInt(req.params.id, 'id')
  const parsed = distributionRuleSchema.safeParse(req.body)
  if (!parsed.success) {
    return res.status(400).json({ errors: fieldErrors(parsed.error) })
  }
  validatePercentages(parsed.data)

  const [updated] = await db
    .update(distributionRules)
    .set({
      name: parsed.data.name,
      needsPct: parsed.data.needs_pct,
      wantsPct: parsed.data.wants_pct,
      savingsPct: parsed.data.savings_pct,
    })
    .where(eq(distributionRules.id, id))
    .returning()

  if (!updated) {
    throw new ApiError(404, 'Distribution rule not found')
  }

  return res.status(200).json(formatRule(updated))
}

// DELETE /api/v1/admin/distribution-rules/:id (RF-17)
export async function deleteDistributionRule(req, res) {
  const id = parsePositiveInt(req.params.id, 'id')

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

  return res.status(204).send()
}
