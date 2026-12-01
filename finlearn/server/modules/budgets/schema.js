import {
  pgTable,
  serial,
  text,
  integer,
  doublePrecision,
  boolean,
  timestamp,
  jsonb,
} from 'drizzle-orm/pg-core'
import { users } from '../users/schema.js'

export const distributionRules = pgTable('distribution_rules', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  needsPct: integer('needs_pct').notNull(),
  wantsPct: integer('wants_pct').notNull(),
  savingsPct: integer('savings_pct').notNull(),
  status: text('status').notNull().default('PUBLISHED'), // 'DRAFT' | 'PUBLISHED'
})

export const expenseCategories = pgTable('expense_categories', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  bucket: text('bucket').notNull(), // 'NEEDS' | 'WANTS' | 'SAVINGS'
})

export const budgets = pgTable('budgets', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  month: text('month').notNull(),
  monthlyIncomeCop: doublePrecision('monthly_income_cop').notNull(),
  distributionRuleId: integer('distribution_rule_id')
    .notNull()
    .references(() => distributionRules.id),
  savingsGoalCop: doublePrecision('savings_goal_cop'),
  totalFixedExpensesCop: doublePrecision('total_fixed_expenses_cop').notNull(),
  hasDeficit: boolean('has_deficit').notNull(),
  deficitAlertsJson: jsonb('deficit_alerts_json').notNull(),
  breakdownJson: jsonb('breakdown_json').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

export const budgetFixedExpenses = pgTable('budget_fixed_expenses', {
  id: serial('id').primaryKey(),
  budgetId: integer('budget_id')
    .notNull()
    .references(() => budgets.id, { onDelete: 'cascade' }),
  categoryId: integer('category_id')
    .notNull()
    .references(() => expenseCategories.id),
  name: text('name').notNull(),
  amountCop: doublePrecision('amount_cop').notNull(),
})

export const budgetAiExplanations = pgTable('budget_ai_explanations', {
  id: serial('id').primaryKey(),
  budgetId: integer('budget_id')
    .notNull()
    .unique()
    .references(() => budgets.id, { onDelete: 'cascade' }),
  source: text('source').notNull(), // 'EXTERNAL_AI' | 'LOCAL_FALLBACK'
  fallbackUsed: boolean('fallback_used').notNull().default(false),
  summary: text('summary').notNull(),
  recommendationsJson: jsonb('recommendations_json').notNull(),
  generatedAt: timestamp('generated_at', { withTimezone: true }).notNull().defaultNow(),
})
