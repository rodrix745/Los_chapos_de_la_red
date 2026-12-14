import express from 'express'
import { requireAuth, requireRole } from '../../middleware/auth.js'
import {
  listDistributionRules,
  listExpenseCategories,
  createBudget,
  listBudgets,
  getBudgetDetail,
} from './controllers/budgets.js'
import {
  createDistributionRuleController,
  updateDistributionRuleController,
  deleteDistributionRuleController,
} from './controllers/admin.js'
import {
  createBudgetAiExplanation,
  getBudgetAiExplanation,
} from './controllers/ai.js'

export const budgetRouter = express.Router()

budgetRouter.get('/distribution-rules', requireAuth, listDistributionRules)
budgetRouter.get('/expense-categories', requireAuth, listExpenseCategories)
budgetRouter.get('/budgets', requireAuth, listBudgets)
budgetRouter.post('/budgets', requireAuth, createBudget)
budgetRouter.get('/budgets/:budgetId', requireAuth, getBudgetDetail)
budgetRouter.post('/budgets/:budgetId/ai-explanation', requireAuth, createBudgetAiExplanation)
budgetRouter.get('/budgets/:budgetId/ai-explanation', requireAuth, getBudgetAiExplanation)

budgetRouter.post('/admin/distribution-rules', requireAuth, requireRole('admin'), createDistributionRuleController)
budgetRouter.put('/admin/distribution-rules/:id', requireAuth, requireRole('admin'), updateDistributionRuleController)
budgetRouter.delete('/admin/distribution-rules/:id', requireAuth, requireRole('admin'), deleteDistributionRuleController)
