import http from 'node:http'
import { beforeAll, afterAll, beforeEach, afterEach, it, expect } from 'vitest'
import request from 'supertest'
import { createApp } from '../../app.js'
import { db, pool, migrateToLatest } from '../../settings/db.js'
import { distributionRules, expenseCategories } from './schema.js'

const app = createApp()
let anaToken
let bobToken
let budgetId
let mockAiServer
let receivedPayloads
let mockHandler

beforeAll(async () => {
  await migrateToLatest()
})

beforeEach(async () => {
  receivedPayloads = []
  mockHandler = (req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(
      JSON.stringify({
        summary: 'Análisis externo: tu distribución muestra un excedente en necesidades.',
        recommendations: ['Ajusta gastos fijos de vivienda en 200.000 COP.'],
      }),
    )
  }

  mockAiServer = http.createServer((req, res) => {
    let body = ''
    req.on('data', (chunk) => {
      body += chunk
    })
    req.on('end', () => {
      receivedPayloads.push(JSON.parse(body))
      mockHandler(req, res)
    })
  })

  await new Promise((resolve) => mockAiServer.listen(0, '127.0.0.1', resolve))
  const { port } = mockAiServer.address()
  process.env.AI_EXPLANATION_URL = `http://127.0.0.1:${port}/explain`
  process.env.AI_EXPLANATION_TIMEOUT_MS = '200'

  await pool.query('DELETE FROM budget_ai_explanations')
  await pool.query('DELETE FROM budget_fixed_expenses')
  await pool.query('DELETE FROM budgets')
  await pool.query('DELETE FROM expense_categories')
  await pool.query('DELETE FROM distribution_rules')
  await pool.query('DELETE FROM users')

  const anaReg = await request(app)
    .post('/api/v1/auth/register')
    .send({ email: 'ana.ai@unal.edu.co', nickname: 'AnaSecretoPII', password: 'password123' })
  anaToken = anaReg.body.token

  const bobReg = await request(app)
    .post('/api/v1/auth/register')
    .send({ email: 'bob.ai@unal.edu.co', nickname: 'bob', password: 'password123' })
  bobToken = bobReg.body.token

  const [rule] = await db
    .insert(distributionRules)
    .values({ name: '50/30/20', needsPct: 50, wantsPct: 30, savingsPct: 20, status: 'PUBLISHED' })
    .returning()

  const [catNeeds] = await db
    .insert(expenseCategories)
    .values({ name: 'Vivienda', bucket: 'NEEDS' })
    .returning()

  const budgetRes = await request(app)
    .post('/api/v1/budgets')
    .set('Authorization', `Bearer ${anaToken}`)
    .send({
      month: '2026-12',
      monthly_income_cop: 2000000,
      distribution_rule_id: rule.id,
      fixed_expenses: [
        { category_id: catNeeds.id, name: 'Arriendo Apartamento 402 Calle 45', amount_cop: 1200000 },
      ],
    })

  budgetId = budgetRes.body.budget_id
})

afterEach(async () => {
  delete process.env.AI_EXPLANATION_URL
  delete process.env.AI_EXPLANATION_TIMEOUT_MS
  if (mockAiServer) {
    await new Promise((resolve) => mockAiServer.close(resolve))
  }
})

afterAll(async () => {
  await pool.end()
})

it('requires explicit user consent (BR-37) and sends anonymized data without PII to external AI', async () => {
  const deniedConsent = await request(app)
    .post(`/api/v1/budgets/${budgetId}/ai-explanation`)
    .set('Authorization', `Bearer ${anaToken}`)
    .send({ consent_granted: false })
  expect(deniedConsent.status).toBe(422)
  expect(receivedPayloads).toHaveLength(0)

  const okRes = await request(app)
    .post(`/api/v1/budgets/${budgetId}/ai-explanation`)
    .set('Authorization', `Bearer ${anaToken}`)
    .send({ consent_granted: true })

  expect(okRes.status).toBe(200)
  expect(okRes.body).toMatchObject({
    budget_id: budgetId,
    source: 'EXTERNAL_AI',
    fallback_used: false,
    summary: 'Análisis externo: tu distribución muestra un excedente en necesidades.',
  })

  // Verify outbound payload contains zero PII or personal expense labels (BR-37)
  expect(receivedPayloads).toHaveLength(1)
  const serializedSent = JSON.stringify(receivedPayloads[0])
  expect(serializedSent).not.toContain('ana.ai@unal.edu.co')
  expect(serializedSent).not.toContain('AnaSecretoPII')
  expect(serializedSent).not.toContain('Arriendo Apartamento 402')
  expect(receivedPayloads[0]).toMatchObject({
    currency: 'COP',
    month: '2026-12',
    monthly_income_cop: 2000000,
    has_deficit: true,
  })
})

it('falls back to deterministic local explanation on timeout/error (BR-40) and enforces ownership (BR-22)', async () => {
  // Simulate slow AI endpoint exceeding AI_EXPLANATION_TIMEOUT_MS (200ms)
  mockHandler = (req, res) => {
    setTimeout(() => {
      if (!res.writableEnded) {
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ summary: 'Tarde', recommendations: ['Tarde'] }))
      }
    }, 500)
  }

  const fallbackRes = await request(app)
    .post(`/api/v1/budgets/${budgetId}/ai-explanation`)
    .set('Authorization', `Bearer ${anaToken}`)
    .send({ consent_granted: true })

  expect(fallbackRes.status).toBe(200)
  expect(fallbackRes.body).toMatchObject({
    budget_id: budgetId,
    source: 'LOCAL_FALLBACK',
    fallback_used: true,
  })
  expect(fallbackRes.body.summary).toContain('NEEDS')
  expect(fallbackRes.body.recommendations.length).toBeGreaterThan(0)

  // GET retrieves persisted explanation for owner
  const getOwner = await request(app)
    .get(`/api/v1/budgets/${budgetId}/ai-explanation`)
    .set('Authorization', `Bearer ${anaToken}`)
  expect(getOwner.status).toBe(200)
  expect(getOwner.body.source).toBe('LOCAL_FALLBACK')

  // Other user gets 403 (BR-22)
  const getOther = await request(app)
    .get(`/api/v1/budgets/${budgetId}/ai-explanation`)
    .set('Authorization', `Bearer ${bobToken}`)
  expect(getOther.status).toBe(403)
})
