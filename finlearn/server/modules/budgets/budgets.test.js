import { beforeAll, afterAll, beforeEach, it, expect } from 'vitest'
import request from 'supertest'
import { createApp } from '../../app.js'
import { db, pool, migrateToLatest } from '../../settings/db.js'
import { distributionRules, expenseCategories } from './schema.js'

const app = createApp()
let tokenAna
let tokenBob
let rule503020
let catNeeds
let catWants
let catSavings

beforeAll(async () => {
  await migrateToLatest()
})

beforeEach(async () => {
  await pool.query('DELETE FROM budget_fixed_expenses')
  await pool.query('DELETE FROM budgets')
  await pool.query('DELETE FROM expense_categories')
  await pool.query('DELETE FROM distribution_rules')
  await pool.query('DELETE FROM users')

  const ana = await request(app)
    .post('/api/v1/auth/register')
    .send({ email: 'ana.budget@unal.edu.co', nickname: 'ana', password: 'password123' })
  tokenAna = ana.body.token

  const bob = await request(app)
    .post('/api/v1/auth/register')
    .send({ email: 'bob.budget@unal.edu.co', nickname: 'bob', password: 'password123' })
  tokenBob = bob.body.token

  ;[rule503020] = await db
    .insert(distributionRules)
    .values([
      { name: '50/30/20', needsPct: 50, wantsPct: 30, savingsPct: 20, status: 'PUBLISHED' },
      { name: 'Borrador', needsPct: 60, wantsPct: 20, savingsPct: 20, status: 'DRAFT' },
      { name: 'Inválida', needsPct: 50, wantsPct: 50, savingsPct: 10, status: 'PUBLISHED' },
    ])
    .returning()

  ;[catNeeds, catWants, catSavings] = await db
    .insert(expenseCategories)
    .values([
      { name: 'Vivienda', bucket: 'NEEDS' },
      { name: 'Entretenimiento', bucket: 'WANTS' },
      { name: 'Fondo de Emergencia', bucket: 'SAVINGS' },
    ])
    .returning()
})

afterAll(async () => {
  await pool.end()
})

it('lists only valid published rules (BR-16, BR-33) and expense categories (BR-18)', async () => {
  const rulesRes = await request(app)
    .get('/api/v1/distribution-rules')
    .set('Authorization', `Bearer ${tokenAna}`)
  expect(rulesRes.status).toBe(200)
  expect(rulesRes.body).toEqual([
    { id: rule503020.id, name: '50/30/20', needs_pct: 50, wants_pct: 30, savings_pct: 20 },
  ])

  const catsRes = await request(app)
    .get('/api/v1/expense-categories')
    .set('Authorization', `Bearer ${tokenAna}`)
  expect(catsRes.status).toBe(200)
  expect(catsRes.body).toHaveLength(3)
})

it('creates COP budget plan without deficit and validates negative amounts (BR-14, BR-19, BR-23)', async () => {
  const negRes = await request(app)
    .post('/api/v1/budgets')
    .set('Authorization', `Bearer ${tokenAna}`)
    .send({
      month: '2026-11',
      monthly_income_cop: -100000,
      distribution_rule_id: rule503020.id,
      fixed_expenses: [],
    })
  expect(negRes.status).toBe(422)

  const okRes = await request(app)
    .post('/api/v1/budgets')
    .set('Authorization', `Bearer ${tokenAna}`)
    .send({
      month: '2026-11',
      monthly_income_cop: 2500000,
      distribution_rule_id: rule503020.id,
      savings_goal_cop: 400000,
      fixed_expenses: [
        { category_id: catNeeds.id, name: 'Arriendo', amount_cop: 1100000 },
        { category_id: catWants.id, name: 'Streaming', amount_cop: 100000 },
      ],
    })

  expect(okRes.status).toBe(201)
  expect(okRes.body).toMatchObject({
    month: '2026-11',
    monthly_income_cop: 2500000,
    savings_goal_cop: 400000,
    total_fixed_expenses_cop: 1200000,
    has_deficit: false,
    deficit_alerts: [],
  })
  expect(okRes.body.breakdown).toEqual([
    { bucket: 'NEEDS', percentage: 50, allocated_cop: 1250000, remaining_cop: 150000 },
    { bucket: 'WANTS', percentage: 30, allocated_cop: 750000, remaining_cop: 650000 },
    { bucket: 'SAVINGS', percentage: 20, allocated_cop: 500000, remaining_cop: 500000 },
  ])
})

it('detects bucket deficit alerts (BR-19) and enforces ownership on budget history (BR-22)', async () => {
  const deficitRes = await request(app)
    .post('/api/v1/budgets')
    .set('Authorization', `Bearer ${tokenAna}`)
    .send({
      month: '2026-12',
      monthly_income_cop: 2000000,
      distribution_rule_id: rule503020.id,
      fixed_expenses: [
        { category_id: catNeeds.id, name: 'Arriendo alto', amount_cop: 1300000 },
        { category_id: catSavings.id, name: 'Ahorro programado', amount_cop: 200000 },
      ],
    })

  expect(deficitRes.status).toBe(201)
  expect(deficitRes.body.has_deficit).toBe(true)
  expect(deficitRes.body.deficit_alerts).toHaveLength(1)
  expect(deficitRes.body.deficit_alerts[0]).toMatchObject({
    bucket: 'NEEDS',
    allocated_cop: 1000000,
    spent_cop: 1300000,
    difference_cop: 300000,
  })

  const budgetId = deficitRes.body.budget_id

  const listRes = await request(app)
    .get('/api/v1/budgets?page=1&limit=10')
    .set('Authorization', `Bearer ${tokenAna}`)
  expect(listRes.status).toBe(200)
  expect(listRes.body).toHaveLength(1)

  const forbiddenRes = await request(app)
    .get(`/api/v1/budgets/${budgetId}`)
    .set('Authorization', `Bearer ${tokenBob}`)
  expect(forbiddenRes.status).toBe(403)
})
