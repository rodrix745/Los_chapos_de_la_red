// Simulations model: data access and simulation rules. No HTTP here.
import { and, asc, eq } from 'drizzle-orm'
import { db } from '../../../settings/db.js'
import { ApiError } from '../../../middleware/errors.js'
import { simulationScenarios, simulations, simulationDecisions } from '../schema.js'
import {
  TOTAL_SIMULATION_DAYS,
  roundCop,
  clampWellbeing,
  getDaySpec,
  getScheduledDailyCashflow,
} from './engine.js'

export { TOTAL_SIMULATION_DAYS }

// GET /api/v1/simulations/scenarios (BR-33): raw rows; the view shapes them.
export async function listPublishedScenarioRows() {
  return db
    .select()
    .from(simulationScenarios)
    .where(eq(simulationScenarios.status, 'PUBLISHED'))
    .orderBy(asc(simulationScenarios.id))
}

// POST /api/v1/simulations: the scenario must exist and be PUBLISHED (BR-25).
export async function findPublishedScenarioById(id) {
  const [scenario] = await db
    .select()
    .from(simulationScenarios)
    .where(and(eq(simulationScenarios.id, id), eq(simulationScenarios.status, 'PUBLISHED')))
  return scenario
}

export async function createSimulation(userId, scenario) {
  const [created] = await db
    .insert(simulations)
    .values({
      userId,
      scenarioId: scenario.id,
      status: 'IN_PROGRESS',
      currentDay: 1,
      balanceCop: roundCop(scenario.initialBalanceCop),
      savingsCop: 0,
      debtCop: 0,
      wellbeingScore: 75,
    })
    .returning()
  return created
}

// Returns { sim, scenario } or undefined; ownership is checked by the controller.
export async function findSimulationWithScenarioById(simulationId) {
  const [row] = await db
    .select({
      sim: simulations,
      scenario: simulationScenarios,
    })
    .from(simulations)
    .innerJoin(simulationScenarios, eq(simulations.scenarioId, simulationScenarios.id))
    .where(eq(simulations.id, simulationId))
  return row
}

// POST /api/v1/simulations/:id/decisions (BR-25, BR-28, BR-29): day/status rules,
// option validation, delta computation and the persisted decision log.
export async function applyDecision(sim, scenario, day, decisionId) {
  if (sim.status !== 'IN_PROGRESS') {
    throw new ApiError(409, 'Simulation is already completed (BR-29)')
  }
  if (day !== sim.currentDay) {
    throw new ApiError(409, `Expected decision for day ${sim.currentDay} (BR-29)`)
  }

  const daySpec = getDaySpec(scenario, sim.currentDay)
  const chosenOption = daySpec.options.find((opt) => opt.id === decisionId)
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

  return {
    simulationId: sim.id,
    dayCompleted: sim.currentDay,
    decisionApplied: {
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
    updatedSim,
  }
}

// GET /api/v1/simulations/:id/summary (BR-28, BR-29): state rule + decision log.
export function assertSimulationCompleted(sim) {
  if (sim.status !== 'COMPLETED') {
    throw new ApiError(409, 'Simulation summary is available only after completing day 30 (BR-29)')
  }
}

export async function listDecisionLogs(simulationId) {
  return db
    .select()
    .from(simulationDecisions)
    .where(eq(simulationDecisions.simulationId, simulationId))
    .orderBy(asc(simulationDecisions.day))
}
