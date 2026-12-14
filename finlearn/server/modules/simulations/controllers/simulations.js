import { z } from 'zod'
import { fieldErrors } from '../../users/views/field-errors.js'
import {
  listPublishedScenarioRows,
  findPublishedScenarioById,
  createSimulation,
  findSimulationWithScenarioById,
  applyDecision,
  assertSimulationCompleted,
  listDecisionLogs,
} from '../models/simulations.js'
import { getDaySpec, computeFinalScore } from '../models/engine.js'
import {
  scenarioView,
  stateView,
  decisionResultView,
  summaryView,
} from '../views/simulations.js'
import { ApiError } from '../../../middleware/errors.js'

function parsePositiveInt(raw, label) {
  if (!/^\d+$/.test(String(raw)) || Number(raw) <= 0) {
    throw new ApiError(400, `Invalid ${label}`)
  }
  return Number(raw)
}

// GET /api/v1/simulations/scenarios (BR-33)
export async function listPublishedScenarios(req, res) {
  const rows = await listPublishedScenarioRows()
  return res.status(200).json(rows.map(scenarioView))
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

  const scenario = await findPublishedScenarioById(parsed.data.scenario_id)
  if (!scenario) {
    throw new ApiError(404, 'Scenario not found')
  }

  const created = await createSimulation(req.user.id, scenario)
  return res.status(201).json(stateView(created, scenario, getDaySpec(scenario, created.currentDay)))
}

// GET /api/v1/simulations/:simulationId (BR-29)
export async function getSimulationState(req, res) {
  const simulationId = parsePositiveInt(req.params.simulationId, 'simulationId')
  const { sim, scenario } = await getOwnedSimulationOrThrow(simulationId, req.user.id)
  const daySpec = sim.status === 'COMPLETED' ? null : getDaySpec(scenario, sim.currentDay)
  return res.status(200).json(stateView(sim, scenario, daySpec))
}

const decisionSchema = z.object({
  day: z.number().int().min(1).max(30),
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
  const result = await applyDecision(sim, scenario, parsed.data.day, parsed.data.decision_id)

  const nextDaySpec =
    result.updatedSim.status === 'COMPLETED'
      ? null
      : getDaySpec(scenario, result.updatedSim.currentDay)
  return res
    .status(200)
    .json(decisionResultView(result, result.updatedSim, scenario, nextDaySpec))
}

// GET /api/v1/simulations/:simulationId/summary (BR-28, BR-29)
export async function getSimulationSummary(req, res) {
  const simulationId = parsePositiveInt(req.params.simulationId, 'simulationId')
  const { sim, scenario } = await getOwnedSimulationOrThrow(simulationId, req.user.id)
  assertSimulationCompleted(sim)

  const logs = await listDecisionLogs(simulationId)
  const score = computeFinalScore(sim, scenario)
  return res.status(200).json(summaryView(sim, scenario, logs, score))
}

async function getOwnedSimulationOrThrow(simulationId, userId) {
  const row = await findSimulationWithScenarioById(simulationId)
  if (!row) {
    throw new ApiError(404, 'Simulation not found')
  }
  if (row.sim.userId !== userId) {
    throw new ApiError(403, 'You do not have access to this simulation')
  }
  return row
}
