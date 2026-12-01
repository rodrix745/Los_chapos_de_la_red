import {
  pgTable,
  serial,
  text,
  integer,
  doublePrecision,
  timestamp,
  jsonb,
  uniqueIndex,
} from 'drizzle-orm/pg-core'
import { users } from '../users/schema.js'

export const simulationScenarios = pgTable('simulation_scenarios', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  description: text('description').notNull().default(''),
  difficulty: text('difficulty').notNull().default('BEGINNER'), // 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED'
  initialBalanceCop: doublePrecision('initial_balance_cop').notNull(),
  monthlyIncomeCop: doublePrecision('monthly_income_cop').notNull(),
  fixedExpensesCop: doublePrecision('fixed_expenses_cop').notNull().default(0),
  status: text('status').notNull().default('PUBLISHED'), // 'DRAFT' | 'PUBLISHED'
  daysConfigJson: jsonb('days_config_json').notNull().default([]),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

export const simulations = pgTable('simulations', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  scenarioId: integer('scenario_id')
    .notNull()
    .references(() => simulationScenarios.id),
  status: text('status').notNull().default('IN_PROGRESS'), // 'IN_PROGRESS' | 'COMPLETED'
  currentDay: integer('current_day').notNull().default(1),
  balanceCop: doublePrecision('balance_cop').notNull(),
  savingsCop: doublePrecision('savings_cop').notNull().default(0),
  debtCop: doublePrecision('debt_cop').notNull().default(0),
  wellbeingScore: integer('wellbeing_score').notNull().default(75),
  startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
  completedAt: timestamp('completed_at', { withTimezone: true }),
})

export const simulationDecisions = pgTable(
  'simulation_decisions',
  {
    id: serial('id').primaryKey(),
    simulationId: integer('simulation_id')
      .notNull()
      .references(() => simulations.id, { onDelete: 'cascade' }),
    day: integer('day').notNull(),
    decisionId: integer('decision_id').notNull(),
    decisionLabel: text('decision_label').notNull(),
    consequenceText: text('consequence_text').notNull(),
    balanceDeltaCop: doublePrecision('balance_delta_cop').notNull(),
    savingsDeltaCop: doublePrecision('savings_delta_cop').notNull(),
    debtDeltaCop: doublePrecision('debt_delta_cop').notNull(),
    wellbeingDelta: integer('wellbeing_delta').notNull(),
    balanceAfterCop: doublePrecision('balance_after_cop').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('simulation_decisions_sim_day_idx').on(table.simulationId, table.day)],
)
