import express from 'express'
import { requireAuth, requireRole } from '../../middleware/auth.js'
import {
  listDistributionRules,
  listExpenseCategories,
  createBudget,
  listBudgets,
  getBudgetDetail,
} from './handlers.js'
import {
  createDistributionRule,
  updateDistributionRule,
  deleteDistributionRule,
} from './admin-handlers.js'
import {
  createBudgetAiExplanation,
  getBudgetAiExplanation,
} from './ai-handlers.js'

export const budgetRouter = express.Router()

budgetRouter.get('/distribution-rules', requireAuth, listDistributionRules)
budgetRouter.get('/expense-categories', requireAuth, listExpenseCategories)
budgetRouter.get('/budgets', requireAuth, listBudgets)
budgetRouter.post('/budgets', requireAuth, createBudget)
budgetRouter.get('/budgets/:budgetId', requireAuth, getBudgetDetail)
budgetRouter.post('/budgets/:budgetId/ai-explanation', requireAuth, createBudgetAiExplanation)
budgetRouter.get('/budgets/:budgetId/ai-explanation', requireAuth, getBudgetAiExplanation)

budgetRouter.post('/admin/distribution-rules', requireAuth, requireRole('admin'), createDistributionRule)
budgetRouter.put('/admin/distribution-rules/:id', requireAuth, requireRole('admin'), updateDistributionRule)
budgetRouter.delete('/admin/distribution-rules/:id', requireAuth, requireRole('admin'), deleteDistributionRule)
