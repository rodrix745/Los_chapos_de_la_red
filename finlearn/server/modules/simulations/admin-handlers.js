import { z } from 'zod'
import { eq } from 'drizzle-orm'
import { db } from '../../settings/db.js'
import { ApiError } from '../../middleware/errors.js'
import { fieldErrors } from '../users/field-errors.js'
import { simulationScenarios } from './schema.js'
import { TOTAL_SIMULATION_DAYS, roundCop } from './engine.js'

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

function validateScenarioDomain(data) {
  if (
    data.initial_balance_cop < 0 ||
    data.monthly_income_cop < 0 ||
    data.fixed_expenses_cop < 0
  ) {
    throw new ApiError(422, 'Scenario monetary parameters in COP cannot be negative (BR-25)')
  }

  const seenDays = new Set()
  for (const d of data.days) {
    if (d.day < 1 || d.day > TOTAL_SIMULATION_DAYS) {
      throw new ApiError(422, 'Scenario days must be between 1 and 30 (BR-25)')
    }
    if (seenDays.has(d.day)) {
      throw new ApiError(422, `Duplicate configuration for day ${d.day} (BR-25)`)
    }
    seenDays.add(d.day)
    if (d.options.length < 2) {
      throw new ApiError(422, `Day ${d.day} must define at least 2 decision options (BR-25)`)
    }
  }
}

function formatAdminScenario(row) {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    difficulty: row.difficulty,
    initial_balance_cop: roundCop(row.initialBalanceCop),
    monthly_income_cop: roundCop(row.monthlyIncomeCop),
    fixed_expenses_cop: roundCop(row.fixedExpensesCop),
    status: row.status,
    days: row.daysConfigJson,
  }
}

// POST /api/v1/admin/scenarios (BR-25, BR-33)
export async function createAdminScenario(req, res) {
  const parsed = adminScenarioSchema.safeParse(req.body)
  if (!parsed.success) {
    return res.status(400).json({ errors: fieldErrors(parsed.error) })
  }
  validateScenarioDomain(parsed.data)

  const [created] = await db
    .insert(simulationScenarios)
    .values({
      title: parsed.data.title,
      description: parsed.data.description,
      difficulty: parsed.data.difficulty,
      initialBalanceCop: parsed.data.initial_balance_cop,
      monthlyIncomeCop: parsed.data.monthly_income_cop,
      fixedExpensesCop: parsed.data.fixed_expenses_cop,
      status: parsed.data.status,
      daysConfigJson: parsed.data.days,
    })
    .returning()

  return res.status(201).json(formatAdminScenario(created))
}

// PUT /api/v1/admin/scenarios/:id (BR-25, BR-33)
export async function updateAdminScenario(req, res) {
  const id = parsePositiveInt(req.params.id, 'id')
  const parsed = adminScenarioSchema.safeParse(req.body)
  if (!parsed.success) {
    return res.status(400).json({ errors: fieldErrors(parsed.error) })
  }
  validateScenarioDomain(parsed.data)

  const [updated] = await db
    .update(simulationScenarios)
    .set({
      title: parsed.data.title,
      description: parsed.data.description,
      difficulty: parsed.data.difficulty,
      initialBalanceCop: parsed.data.initial_balance_cop,
      monthlyIncomeCop: parsed.data.monthly_income_cop,
      fixedExpensesCop: parsed.data.fixed_expenses_cop,
      status: parsed.data.status,
      daysConfigJson: parsed.data.days,
    })
    .where(eq(simulationScenarios.id, id))
    .returning()

  if (!updated) {
    throw new ApiError(404, 'Scenario not found')
  }

  return res.status(200).json(formatAdminScenario(updated))
}
