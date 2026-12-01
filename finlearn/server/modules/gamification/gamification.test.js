import { beforeAll, afterAll, beforeEach, it, expect } from 'vitest'
import request from 'supertest'
import { createApp } from '../../app.js'
import { db, pool, migrateToLatest } from '../../settings/db.js'
import {
  learningPaths,
  learningModules,
  lessons,
  userLessonProgress,
} from '../learning/schema.js'
import { distributionRules } from '../budgets/schema.js'

const app = createApp()
let token
let userId
let lesson1
let rule503020

beforeAll(async () => {
  await migrateToLatest()
})

beforeEach(async () => {
  await pool.query('DELETE FROM user_badges')
  await pool.query('DELETE FROM badges')
  await pool.query('DELETE FROM budget_fixed_expenses')
  await pool.query('DELETE FROM budgets')
  await pool.query('DELETE FROM distribution_rules')
  await pool.query('DELETE FROM user_lesson_progress')
  await pool.query('DELETE FROM lessons')
  await pool.query('DELETE FROM modules')
  await pool.query('DELETE FROM learning_paths')
  await pool.query('DELETE FROM users')

  const reg = await request(app)
    .post('/api/v1/auth/register')
    .send({ email: 'gamer@unal.edu.co', nickname: 'sofia', password: 'password123' })
  token = reg.body.token
  userId = reg.body.user.id

  const [path] = await db
    .insert(learningPaths)
    .values({ title: 'Ruta Gamificada', status: 'PUBLISHED', orderIndex: 1 })
    .returning()

  const [mod] = await db
    .insert(learningModules)
    .values({ learningPathId: path.id, title: 'Módulo 1', status: 'PUBLISHED', orderIndex: 1 })
    .returning()

  ;[lesson1] = await db
    .insert(lessons)
    .values({
      moduleId: mod.id,
      title: 'Lección 1',
      contentMarkdown: '# Contenido',
      status: 'PUBLISHED',
      orderIndex: 1,
    })
    .returning()

  ;[rule503020] = await db
    .insert(distributionRules)
    .values({ name: '50/30/20', needsPct: 50, wantsPct: 30, savingsPct: 20, status: 'PUBLISHED' })
    .returning()
})

afterAll(async () => {
  await pool.end()
})

it('starts new user at level 1 with 0 XP and all badges locked (BR-12, BR-13)', async () => {
  const statusRes = await request(app)
    .get('/api/v1/users/me/gamification')
    .set('Authorization', `Bearer ${token}`)

  expect(statusRes.status).toBe(200)
  expect(statusRes.body).toEqual({
    total_xp: 0,
    current_level: 1,
    xp_to_next_level: 200,
    current_streak_days: 0,
    longest_streak_days: 0,
  })

  const badgesRes = await request(app)
    .get('/api/v1/users/me/badges')
    .set('Authorization', `Bearer ${token}`)

  expect(badgesRes.status).toBe(200)
  expect(badgesRes.body.length).toBeGreaterThanOrEqual(4)
  expect(badgesRes.body.every((b) => b.unlocked === false && b.unlocked_at === null)).toBe(true)
})

it('awards XP, levels up, tracks streaks and unlocks badges on user actions (BR-12, BR-13)', async () => {
  // Complete lesson -> +50 XP + FIRST_LESSON (+25 XP)
  await request(app)
    .post(`/api/v1/lessons/${lesson1.id}/complete`)
    .set('Authorization', `Bearer ${token}`)

  // Create budget -> +60 XP + FIRST_BUDGET (+50 XP) => 185 XP total
  await request(app)
    .post('/api/v1/budgets')
    .set('Authorization', `Bearer ${token}`)
    .send({
      month: '2026-12',
      monthly_income_cop: 2500000,
      distribution_rule_id: rule503020.id,
      fixed_expenses: [],
    })

  // Backdate lesson completion to yesterday so we have a 2-day active streak
  const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000)
  await db.update(userLessonProgress).set({ completedAt: yesterday })

  const statusRes = await request(app)
    .get('/api/v1/users/me/gamification')
    .set('Authorization', `Bearer ${token}`)

  expect(statusRes.status).toBe(200)
  expect(statusRes.body).toEqual({
    total_xp: 185,
    current_level: 1,
    xp_to_next_level: 15,
    current_streak_days: 2,
    longest_streak_days: 2,
  })

  const badgesRes = await request(app)
    .get('/api/v1/users/me/badges')
    .set('Authorization', `Bearer ${token}`)

  const firstLesson = badgesRes.body.find((b) => b.code === 'FIRST_LESSON')
  const firstBudget = badgesRes.body.find((b) => b.code === 'FIRST_BUDGET')
  const firstQuiz = badgesRes.body.find((b) => b.code === 'FIRST_QUIZ')

  expect(firstLesson).toMatchObject({ code: 'FIRST_LESSON', unlocked: true })
  expect(firstLesson.unlocked_at).toBeTruthy()
  expect(firstBudget).toMatchObject({
    code: 'FIRST_BUDGET',
    name: 'Primer Presupuesto',
    unlocked: true,
  })
  expect(firstQuiz).toMatchObject({ code: 'FIRST_QUIZ', unlocked: false, unlocked_at: null })
})
