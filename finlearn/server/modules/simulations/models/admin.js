// Scenario admin model: persistence and scenario rules (BR-25, BR-33).
import { eq } from 'drizzle-orm'
import { db } from '../../../settings/db.js'
import { ApiError } from '../../../middleware/errors.js'
import { simulationScenarios } from '../schema.js'
import { TOTAL_SIMULATION_DAYS } from './engine.js'

// Domain rules over an already-validated request body.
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

// POST /api/v1/admin/scenarios (BR-25, BR-33)
export async function createScenario(data) {
  validateScenarioDomain(data)
  const [created] = await db
    .insert(simulationScenarios)
    .values({
      title: data.title,
      description: data.description,
      difficulty: data.difficulty,
      initialBalanceCop: data.initial_balance_cop,
      monthlyIncomeCop: data.monthly_income_cop,
      fixedExpensesCop: data.fixed_expenses_cop,
      status: data.status,
      daysConfigJson: data.days,
    })
    .returning()
  return created
}

// PUT /api/v1/admin/scenarios/:id (BR-25, BR-33). Row or undefined.
export async function updateScenario(id, data) {
  validateScenarioDomain(data)
  const [updated] = await db
    .update(simulationScenarios)
    .set({
      title: data.title,
      description: data.description,
      difficulty: data.difficulty,
      initialBalanceCop: data.initial_balance_cop,
      monthlyIncomeCop: data.monthly_income_cop,
      fixedExpensesCop: data.fixed_expenses_cop,
      status: data.status,
      daysConfigJson: data.days,
    })
    .where(eq(simulationScenarios.id, id))
    .returning()
  return updated
}
