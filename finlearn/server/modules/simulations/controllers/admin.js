import { z } from 'zod'
import { fieldErrors } from '../../users/views/field-errors.js'
import { createScenario, updateScenario } from '../models/admin.js'
import { adminScenarioView } from '../views/simulations.js'
import { ApiError } from '../../../middleware/errors.js'

function parsePositiveInt(raw, label) {
  if (!/^\d+$/.test(String(raw)) || Number(raw) <= 0) {
    throw new ApiError(400, `Invalid ${label}`)
  }
  return Number(raw)
}

const dayOptionSchema = z.object({
  id: z.number().int().positive().optional(),
  label: z.string().trim().min(1),
  balance_delta_cop: z.number().finite().default(0),
  savings_delta_cop: z.number().finite().default(0),
  debt_delta_cop: z.number().finite().default(0),
  wellbeing_delta: z.number().int().default(0),
  consequence_text: z.string().trim().min(1).optional(),
})

const dayConfigSchema = z.object({
  day: z.number().int(),
  prompt: z.string().trim().min(1),
  options: z.array(dayOptionSchema),
})

const adminScenarioSchema = z.object({
  title: z.string().trim().min(1),
  description: z.string().trim().optional().default(''),
  difficulty: z.enum(['BEGINNER', 'INTERMEDIATE', 'ADVANCED']).optional().default('BEGINNER'),
  initial_balance_cop: z.number().finite(),
  monthly_income_cop: z.number().finite(),
  fixed_expenses_cop: z.number().finite().optional().default(0),
  status: z.enum(['DRAFT', 'PUBLISHED']).optional().default('PUBLISHED'),
  days: z.array(dayConfigSchema).optional().default([]),
})

// POST /api/v1/admin/scenarios (BR-25, BR-33)
export async function createAdminScenarioController(req, res) {
  const parsed = adminScenarioSchema.safeParse(req.body)
  if (!parsed.success) {
    return res.status(400).json({ errors: fieldErrors(parsed.error) })
  }

  const created = await createScenario(parsed.data)
  return res.status(201).json(adminScenarioView(created))
}

// PUT /api/v1/admin/scenarios/:id (BR-25, BR-33)
export async function updateAdminScenarioController(req, res) {
  const id = parsePositiveInt(req.params.id, 'id')
  const parsed = adminScenarioSchema.safeParse(req.body)
  if (!parsed.success) {
    return res.status(400).json({ errors: fieldErrors(parsed.error) })
  }

  const updated = await updateScenario(id, parsed.data)
  if (!updated) {
    throw new ApiError(404, 'Scenario not found')
  }

  return res.status(200).json(adminScenarioView(updated))
}
