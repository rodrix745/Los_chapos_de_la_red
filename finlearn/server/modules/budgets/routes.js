import express from 'express'
import { requireAuth } from '../../middleware/auth.js'
import {
  listDistributionRules,
  listExpenseCategories,
  createBudget,
  listBudgets,
  getBudgetDetail,
} from './handlers.js'

export const budgetRouter = express.Router()

budgetRouter.get('/distribution-rules', requireAuth, listDistributionRules)
budgetRouter.get('/expense-categories', requireAuth, listExpenseCategories)
budgetRouter.get('/budgets', requireAuth, listBudgets)
budgetRouter.post('/budgets', requireAuth, createBudget)
budgetRouter.get('/budgets/:budgetId', requireAuth, getBudgetDetail)
