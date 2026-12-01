import { z } from 'zod'
import { and, asc, eq } from 'drizzle-orm'
import { db } from '../../settings/db.js'
import { ApiError } from '../../middleware/errors.js'
import { fieldErrors } from '../users/field-errors.js'
import { simulationScenarios, simulations, simulationDecisions } from './schema.js'
import {
  TOTAL_SIMULATION_DAYS,
  roundCop,
  clampWellbeing,
  getDaySpec,
  getScheduledDailyCashflow,
  formatSimulationState,
  buildSimulationSummary,
} from './engine.js'

function parsePositiveInt(raw, label) {
  if (!/^\d+$/.test(String(raw)) || Number(raw) <= 0) {
    throw new ApiError(400, `Invalid ${label}`)
  }
  return Number(raw)
}

async function getOwnedSimulationOrThrow(simulationId, userId) {
  const [row] = await db
    .select({
      sim: simulations,
      scenario: simulationScenarios,
    })
    .from(simulations)
    .innerJoin(simulationScenarios, eq(simulations.scenarioId, simulationScenarios.id))
    .where(eq(simulations.id, simulationId))

  if (!row) {
    throw new ApiError(404, 'Simulation not found')
  }
  if (row.sim.userId !== userId) {
    throw new ApiError(403, 'You do not have access to this simulation')
  }
  return row
}

// GET /api/v1/simulations/scenarios (BR-33)
export async function listPublishedScenarios(req, res) {
  const rows = await db
    .select()
    .from(simulationScenarios)
    .where(eq(simulationScenarios.status, 'PUBLISHED'))
    .orderBy(asc(simulationScenarios.id))

  return res.status(200).json(
    rows.map((s) => ({
      id: s.id,
      title: s.title,
      description: s.description,
      difficulty: s.difficulty,
      initial_balance_cop: roundCop(s.initialBalanceCop),
      monthly_income_cop: roundCop(s.monthlyIncomeCop),
      fixed_expenses_cop: roundCop(s.fixedExpensesCop),
    })),
  )
}

const startSimulationSchema = z.object({
  scenario_id: z.number().int().positive(),
})

// POST /api/v1/simulations (BR-25, BR-29)
export async function startSimulation(req, res) {
  const parsed = startSimulationSchema.safeParse(req.body)
  if (!parsed.success) {
    return res.status(400).json({ errors: fieldErrors(parsed.error) })
  }

  const [scenario] = await db
    .select()
    .from(simulationScenarios)
    .where(
      and(
        eq(simulationScenarios.id, parsed.data.scenario_id),
        eq(simulationScenarios.status, 'PUBLISHED'),
      ),
    )

  if (!scenario) {
    throw new ApiError(404, 'Scenario not found')
  }

  const [created] = await db
    .insert(simulations)
    .values({
      userId: req.user.id,
      scenarioId: scenario.id,
      status: 'IN_PROGRESS',
      currentDay: 1,
      balanceCop: roundCop(scenario.initialBalanceCop),
      savingsCop: 0,
      debtCop: 0,
      wellbeingScore: 75,
    })
    .returning()

  return res.status(201).json(formatSimulationState(created, scenario))
}

// GET /api/v1/simulations/:simulationId (BR-29)
export async function getSimulationState(req, res) {
  const simulationId = parsePositiveInt(req.params.simulationId, 'simulationId')
  const { sim, scenario } = await getOwnedSimulationOrThrow(simulationId, req.user.id)
  return res.status(200).json(formatSimulationState(sim, scenario))
}

const decisionSchema = z.object({
  day: z.number().int().min(1).max(TOTAL_SIMULATION_DAYS),
  decision_id: z.number().int().positive(),
})

// POST /api/v1/simulations/:simulationId/decisions (BR-25, BR-28, BR-29)
export async function submitSimulationDecision(req, res) {
  const simulationId = parsePositiveInt(req.params.simulationId, 'simulationId')
  const parsed = decisionSchema.safeParse(req.body)
  if (!parsed.success) {
    return res.status(400).json({ errors: fieldErrors(parsed.error) })
  }

  const { sim, scenario } = await getOwnedSimulationOrThrow(simulationId, req.user.id)

  if (sim.status !== 'IN_PROGRESS') {
    throw new ApiError(409, 'Simulation is already completed (BR-29)')
  }
  if (parsed.data.day !== sim.currentDay) {
    throw new ApiError(409, `Expected decision for day ${sim.currentDay} (BR-29)`)
  }

  const daySpec = getDaySpec(scenario, sim.currentDay)
  const chosenOption = daySpec.options.find((opt) => opt.id === parsed.data.decision_id)
  if (!chosenOption) {
    throw new ApiError(422, 'Decision option is not valid for the current day (BR-25)')
  }

  const scheduledCashflow = getScheduledDailyCashflow(scenario, sim.currentDay)
  const balanceDeltaCop = roundCop(chosenOption.balance_delta_cop + scheduledCashflow)
  const savingsDeltaCop = roundCop(chosenOption.savings_delta_cop)
  const debtDeltaCop = roundCop(chosenOption.debt_delta_cop)
  const wellbeingDelta = chosenOption.wellbeing_delta

  const nextBalanceCop = roundCop(sim.balanceCop + balanceDeltaCop)
  const nextSavingsCop = roundCop(Math.max(0, sim.savingsCop + savingsDeltaCop))
  const nextDebtCop = roundCop(Math.max(0, sim.debtCop + debtDeltaCop))
  const nextWellbeing = clampWellbeing(sim.wellbeingScore + wellbeingDelta)

  const isFinalDay = sim.currentDay >= TOTAL_SIMULATION_DAYS
  const nextStatus = isFinalDay ? 'COMPLETED' : 'IN_PROGRESS'
  const nextDay = isFinalDay ? TOTAL_SIMULATION_DAYS : sim.currentDay + 1
  const completedAt = isFinalDay ? new Date() : null

  const updatedSim = await db.transaction(async (tx) => {
    await tx.insert(simulationDecisions).values({
      simulationId: sim.id,
      day: sim.currentDay,
      decisionId: chosenOption.id,
      decisionLabel: chosenOption.label,
      consequenceText: chosenOption.consequence_text,
      balanceDeltaCop,
      savingsDeltaCop,
      debtDeltaCop,
      wellbeingDelta,
      balanceAfterCop: nextBalanceCop,
    })

    const [updated] = await tx
      .update(simulations)
      .set({
        status: nextStatus,
        currentDay: nextDay,
        balanceCop: nextBalanceCop,
        savingsCop: nextSavingsCop,
        debtCop: nextDebtCop,
        wellbeingScore: nextWellbeing,
        completedAt,
      })
      .where(eq(simulations.id, sim.id))
      .returning()

    return updated
  })

  return res.status(200).json({
    simulation_id: sim.id,
    day_completed: sim.currentDay,
    decision_applied: {
      id: chosenOption.id,
      label: chosenOption.label,
      consequence_text: chosenOption.consequence_text,
    },
    impact: {
      balance_delta_cop: balanceDeltaCop,
      savings_delta_cop: savingsDeltaCop,
      debt_delta_cop: debtDeltaCop,
      wellbeing_delta: wellbeingDelta,
    },
    updated_state: formatSimulationState(updatedSim, scenario),
  })
}

// GET /api/v1/simulations/:simulationId/summary (BR-28, BR-29)
export async function getSimulationSummary(req, res) {
  const simulationId = parsePositiveInt(req.params.simulationId, 'simulationId')
  const { sim, scenario } = await getOwnedSimulationOrThrow(simulationId, req.user.id)

  if (sim.status !== 'COMPLETED') {
    throw new ApiError(409, 'Simulation summary is available only after completing day 30 (BR-29)')
  }

  const logs = await db
    .select()
    .from(simulationDecisions)
    .where(eq(simulationDecisions.simulationId, sim.id))
    .orderBy(asc(simulationDecisions.day))

  return res.status(200).json(buildSimulationSummary(sim, scenario, logs))
}
