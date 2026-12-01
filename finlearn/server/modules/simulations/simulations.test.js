import { beforeAll, afterAll, beforeEach, it, expect } from 'vitest'
import request from 'supertest'
import { createApp } from '../../app.js'
import { pool, migrateToLatest } from '../../settings/db.js'

const app = createApp()
let adminToken
let anaToken
let bobToken

beforeAll(async () => {
  await migrateToLatest()
})

beforeEach(async () => {
  await pool.query('DELETE FROM simulation_decisions')
  await pool.query('DELETE FROM simulations')
  await pool.query('DELETE FROM simulation_scenarios')
  await pool.query('DELETE FROM users')

  const adminReg = await request(app)
    .post('/api/v1/auth/register')
    .send({ email: 'admin.sim@unal.edu.co', nickname: 'admin', password: 'password123' })
  await pool.query("UPDATE users SET role = 'admin' WHERE id = $1", [adminReg.body.user.id])
  adminToken = adminReg.body.token

  const anaReg = await request(app)
    .post('/api/v1/auth/register')
    .send({ email: 'ana.sim@unal.edu.co', nickname: 'ana', password: 'password123' })
  anaToken = anaReg.body.token

  const bobReg = await request(app)
    .post('/api/v1/auth/register')
    .send({ email: 'bob.sim@unal.edu.co', nickname: 'bob', password: 'password123' })
  bobToken = bobReg.body.token
})

afterAll(async () => {
  await pool.end()
})

it('admin creates/updates scenarios (BR-25) and learners only see PUBLISHED ones (BR-33)', async () => {
  const invalidNeg = await request(app)
    .post('/api/v1/admin/scenarios')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      title: 'Inválido',
      initial_balance_cop: -50000,
      monthly_income_cop: 2000000,
    })
  expect(invalidNeg.status).toBe(422)

  const draftRes = await request(app)
    .post('/api/v1/admin/scenarios')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      title: 'Escenario Borrador',
      description: 'Oculto',
      initial_balance_cop: 500000,
      monthly_income_cop: 1800000,
      status: 'DRAFT',
    })
  expect(draftRes.status).toBe(201)

  const pubRes = await request(app)
    .post('/api/v1/admin/scenarios')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      title: 'Primer Empleo en Bogotá',
      description: 'Gestiona tu primer salario de 2.400.000 COP',
      difficulty: 'BEGINNER',
      initial_balance_cop: 600000,
      monthly_income_cop: 2400000,
      fixed_expenses_cop: 1200000,
      status: 'PUBLISHED',
    })
  expect(pubRes.status).toBe(201)

  const updatedRes = await request(app)
    .put(`/api/v1/admin/scenarios/${pubRes.body.id}`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      title: 'Primer Empleo en Bogotá (Actualizado)',
      description: 'Gestiona tu primer salario de 2.400.000 COP',
      difficulty: 'BEGINNER',
      initial_balance_cop: 600000,
      monthly_income_cop: 2400000,
      fixed_expenses_cop: 1200000,
      status: 'PUBLISHED',
    })
  expect(updatedRes.status).toBe(200)

  // Learner sees only PUBLISHED scenarios
  const listRes = await request(app)
    .get('/api/v1/simulations/scenarios')
    .set('Authorization', `Bearer ${anaToken}`)
  expect(listRes.status).toBe(200)
  expect(listRes.body).toHaveLength(1)
  expect(listRes.body[0].title).toBe('Primer Empleo en Bogotá (Actualizado)')

  // Starting a DRAFT scenario returns 404
  const startDraft = await request(app)
    .post('/api/v1/simulations')
    .set('Authorization', `Bearer ${anaToken}`)
    .send({ scenario_id: draftRes.body.id })
  expect(startDraft.status).toBe(404)
})

it('runs a full 30-day simulation lifecycle, enforces sequence/ownership (BR-29) and produces decision log summary (BR-28)', async () => {
  const scenarioRes = await request(app)
    .post('/api/v1/admin/scenarios')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      title: 'Reto 30 Días',
      initial_balance_cop: 1000000,
      monthly_income_cop: 2400000,
      fixed_expenses_cop: 900000,
      status: 'PUBLISHED',
    })
  const scenarioId = scenarioRes.body.id

  const startRes = await request(app)
    .post('/api/v1/simulations')
    .set('Authorization', `Bearer ${anaToken}`)
    .send({ scenario_id: scenarioId })
  expect(startRes.status).toBe(201)
  expect(startRes.body).toMatchObject({
    scenario_id: scenarioId,
    status: 'IN_PROGRESS',
    current_day: 1,
    total_days: 30,
    balance_cop: 1000000,
  })
  const simId = startRes.body.simulation_id

  // Other user cannot inspect simulation (403)
  const forbiddenGet = await request(app)
    .get(`/api/v1/simulations/${simId}`)
    .set('Authorization', `Bearer ${bobToken}`)
  expect(forbiddenGet.status).toBe(403)

  // Summary before day 30 returns 409 (BR-29)
  const prematureSummary = await request(app)
    .get(`/api/v1/simulations/${simId}/summary`)
    .set('Authorization', `Bearer ${anaToken}`)
  expect(prematureSummary.status).toBe(409)

  // Out-of-order day returns 409
  const wrongDay = await request(app)
    .post(`/api/v1/simulations/${simId}/decisions`)
    .set('Authorization', `Bearer ${anaToken}`)
    .send({ day: 2, decision_id: 201 })
  expect(wrongDay.status).toBe(409)

  // Invalid decision option returns 422 (BR-25)
  const invalidOption = await request(app)
    .post(`/api/v1/simulations/${simId}/decisions`)
    .set('Authorization', `Bearer ${anaToken}`)
    .send({ day: 1, decision_id: 9999 })
  expect(invalidOption.status).toBe(422)

  // Play all 30 days choosing the first (prudent) option each day
  let currentState = startRes.body
  for (let day = 1; day <= 30; day += 1) {
    const firstOptionId = currentState.available_decisions[0].id
    const stepRes = await request(app)
      .post(`/api/v1/simulations/${simId}/decisions`)
      .set('Authorization', `Bearer ${anaToken}`)
      .send({ day, decision_id: firstOptionId })

    expect(stepRes.status).toBe(200)
    expect(stepRes.body.day_completed).toBe(day)
    currentState = stepRes.body.updated_state
  }

  expect(currentState.status).toBe('COMPLETED')
  expect(currentState.available_decisions).toEqual([])

  // Further decisions after completion fail with 409
  const postCompleteDecision = await request(app)
    .post(`/api/v1/simulations/${simId}/decisions`)
    .set('Authorization', `Bearer ${anaToken}`)
    .send({ day: 30, decision_id: 3001 })
  expect(postCompleteDecision.status).toBe(409)

  // Summary now returns 200 with 30-day log (BR-28)
  const summaryRes = await request(app)
    .get(`/api/v1/simulations/${simId}/summary`)
    .set('Authorization', `Bearer ${anaToken}`)
  expect(summaryRes.status).toBe(200)
  expect(summaryRes.body.status).toBe('COMPLETED')
  expect(summaryRes.body.decision_log).toHaveLength(30)
  expect(summaryRes.body.final_savings_cop).toBeGreaterThan(0)
})
