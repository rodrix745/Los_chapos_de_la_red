import { beforeAll, afterAll, beforeEach, it, expect } from 'vitest'
import request from 'supertest'
import { createApp } from '../../app.js'
import { pool, migrateToLatest } from '../../settings/db.js'

const app = createApp()
let adminToken
let learnerToken
let learnerId

beforeAll(async () => {
  await migrateToLatest()
})

beforeEach(async () => {
  await pool.query('DELETE FROM budget_fixed_expenses')
  await pool.query('DELETE FROM budgets')
  await pool.query('DELETE FROM distribution_rules')
  await pool.query('DELETE FROM users')

  const adminReg = await request(app)
    .post('/api/v1/auth/register')
    .send({ email: 'admin.r2@unal.edu.co', nickname: 'admin', password: 'password123' })
  await pool.query("UPDATE users SET role = 'admin' WHERE id = $1", [adminReg.body.user.id])
  adminToken = adminReg.body.token

  const learnerReg = await request(app)
    .post('/api/v1/auth/register')
    .send({ email: 'learner.r2@unal.edu.co', nickname: 'carlos', password: 'password123' })
  learnerToken = learnerReg.body.token
  learnerId = learnerReg.body.user.id
})

afterAll(async () => {
  await pool.end()
})

it('manages users, roles (BR-03) and logical deactivation (BR-06)', async () => {
  const listRes = await request(app)
    .get('/api/v1/admin/users?role=LEARNER&is_active=true')
    .set('Authorization', `Bearer ${adminToken}`)
  expect(listRes.status).toBe(200)
  expect(listRes.body).toHaveLength(1)
  expect(listRes.body[0].password).toBeUndefined()

  // Deactivate user (BR-06)
  const deactivateRes = await request(app)
    .patch(`/api/v1/admin/users/${learnerId}/status`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ is_active: false })
  expect(deactivateRes.status).toBe(200)
  expect(deactivateRes.body.is_active).toBe(false)

  // Deactivated user cannot login or use existing token (403)
  const loginBlocked = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: 'learner.r2@unal.edu.co', password: 'password123' })
  expect(loginBlocked.status).toBe(403)

  const sessionBlocked = await request(app)
    .get('/api/v1/users/me')
    .set('Authorization', `Bearer ${learnerToken}`)
  expect(sessionBlocked.status).toBe(403)

  // Reactivate and promote role (BR-03)
  await request(app)
    .patch(`/api/v1/admin/users/${learnerId}/status`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ is_active: true })

  const roleRes = await request(app)
    .patch(`/api/v1/admin/users/${learnerId}/role`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ role: 'ADMIN' })
  expect(roleRes.status).toBe(200)
  expect(roleRes.body.role).toBe('admin')
})

it('creates, updates and deletes distribution rules while blocking deletion if in use (BR-16, RF-17)', async () => {
  const invalidSum = await request(app)
    .post('/api/v1/admin/distribution-rules')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ name: 'Mala', needs_pct: 60, wants_pct: 30, savings_pct: 20 })
  expect(invalidSum.status).toBe(422)

  const created = await request(app)
    .post('/api/v1/admin/distribution-rules')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ name: 'Regla 50/30/20', needs_pct: 50, wants_pct: 30, savings_pct: 20 })
  expect(created.status).toBe(201)
  const ruleId = created.body.id

  const updated = await request(app)
    .put(`/api/v1/admin/distribution-rules/${ruleId}`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ name: 'Regla 60/20/20', needs_pct: 60, wants_pct: 20, savings_pct: 20 })
  expect(updated.status).toBe(200)
  expect(updated.body.needs_pct).toBe(60)

  // Attach a budget to this rule -> deletion must fail with 409 (RF-17)
  await request(app)
    .post('/api/v1/budgets')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      month: '2026-12',
      monthly_income_cop: 3000000,
      distribution_rule_id: ruleId,
      fixed_expenses: [],
    })

  const conflictDelete = await request(app)
    .delete(`/api/v1/admin/distribution-rules/${ruleId}`)
    .set('Authorization', `Bearer ${adminToken}`)
  expect(conflictDelete.status).toBe(409)

  // Unused rule can be deleted (204)
  const unused = await request(app)
    .post('/api/v1/admin/distribution-rules')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ name: 'Temporal', needs_pct: 70, wants_pct: 20, savings_pct: 10 })
  const deleted = await request(app)
    .delete(`/api/v1/admin/distribution-rules/${unused.body.id}`)
    .set('Authorization', `Bearer ${adminToken}`)
  expect(deleted.status).toBe(204)
})
