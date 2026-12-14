import { z } from 'zod'
import { fieldErrors } from '../../users/views/field-errors.js'
import {
  createDistributionRule,
  updateDistributionRule,
  deleteDistributionRule,
} from '../models/budgets.js'
import { ruleView } from '../views/budgets.js'
import { ApiError } from '../../../middleware/errors.js'

function parsePositiveInt(raw, label) {
  if (!/^\d+$/.test(String(raw)) || Number(raw) <= 0) {
    throw new ApiError(400, `Invalid ${label}`)
  }
  return Number(raw)
}

const distributionRuleSchema = z.object({
  name: z.string().trim().min(1),
  needs_pct: z.number().int(),
  wants_pct: z.number().int(),
  savings_pct: z.number().int(),
})

// POST /api/v1/admin/distribution-rules (BR-16, BR-33)
export async function createDistributionRuleController(req, res) {
  const parsed = distributionRuleSchema.safeParse(req.body)
  if (!parsed.success) {
    return res.status(400).json({ errors: fieldErrors(parsed.error) })
  }

  const created = await createDistributionRule(parsed.data)
  return res.status(201).json(ruleView(created))
}

// PUT /api/v1/admin/distribution-rules/:id (BR-16, BR-33)
export async function updateDistributionRuleController(req, res) {
  const id = parsePositiveInt(req.params.id, 'id')
  const parsed = distributionRuleSchema.safeParse(req.body)
  if (!parsed.success) {
    return res.status(400).json({ errors: fieldErrors(parsed.error) })
  }

  const updated = await updateDistributionRule(id, parsed.data)
  if (!updated) {
    throw new ApiError(404, 'Distribution rule not found')
  }

  return res.status(200).json(ruleView(updated))
}

// DELETE /api/v1/admin/distribution-rules/:id (RF-17)
export async function deleteDistributionRuleController(req, res) {
  const id = parsePositiveInt(req.params.id, 'id')
  await deleteDistributionRule(id)
  return res.status(204).send()
}
