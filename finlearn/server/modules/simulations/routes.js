import express from 'express'
import { requireAuth, requireRole } from '../../middleware/auth.js'
import {
  listPublishedScenarios,
  startSimulation,
  getSimulationState,
  submitSimulationDecision,
  getSimulationSummary,
} from './handlers.js'
import { createAdminScenario, updateAdminScenario } from './admin-handlers.js'

export const simulationRouter = express.Router()

simulationRouter.get('/simulations/scenarios', requireAuth, listPublishedScenarios)
simulationRouter.post('/simulations', requireAuth, startSimulation)
simulationRouter.get('/simulations/:simulationId', requireAuth, getSimulationState)
simulationRouter.post('/simulations/:simulationId/decisions', requireAuth, submitSimulationDecision)
simulationRouter.get('/simulations/:simulationId/summary', requireAuth, getSimulationSummary)

simulationRouter.post('/admin/scenarios', requireAuth, requireRole('admin'), createAdminScenario)
simulationRouter.put('/admin/scenarios/:id', requireAuth, requireRole('admin'), updateAdminScenario)
