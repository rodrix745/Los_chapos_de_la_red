import { beforeAll, afterAll, beforeEach, it, expect } from 'vitest'
import request from 'supertest'
import { createApp } from '../../app.js'
import { db, pool, migrateToLatest } from '../../settings/db.js'
import { learningPaths, learningModules, lessons } from './schema.js'

const app = createApp()
let learnerToken
let adminToken
let lesson1

beforeAll(async () => {
  await migrateToLatest()
})

beforeEach(async () => {
  await pool.query('DELETE FROM user_lesson_progress')
  await pool.query('DELETE FROM lessons')
  await pool.query('DELETE FROM modules')
  await pool.query('DELETE FROM learning_paths')
  await pool.query('DELETE FROM users')

  const reg = await request(app)
    .post('/api/v1/auth/register')
    .send({ email: 'player@unal.edu.co', nickname: 'ana', password: 'password123' })
  learnerToken = reg.body.token

  const adminReg = await request(app)
    .post('/api/v1/auth/register')
    .send({ email: 'admin@unal.edu.co', nickname: 'admin', password: 'password123' })
  await pool.query("UPDATE users SET role = 'admin' WHERE id = $1", [adminReg.body.user.id])
  adminToken = adminReg.body.token

  const [path] = await db
    .insert(learningPaths)
    .values({ title: 'Ruta Base', description: 'Desc', status: 'PUBLISHED', orderIndex: 1 })
    .returning()

  const [mod] = await db
    .insert(learningModules)
    .values({ learningPathId: path.id, title: 'Módulo 1', orderIndex: 1, status: 'PUBLISHED' })
    .returning()

  ;[lesson1] = await db
    .insert(lessons)
    .values({
      moduleId: mod.id,
      title: 'Lección 1',
      contentMarkdown: '# Intro',
      status: 'PUBLISHED',
      orderIndex: 1,
    })
    .returning()
})

afterAll(async () => {
  await pool.end()
})

it('admin creates, updates, prevents circular prerequisites (BR-09) and publishes lessons (BR-15)', async () => {
  const forbidden = await request(app)
    .post('/api/v1/admin/lessons')
    .set('Authorization', `Bearer ${learnerToken}`)
    .send({ title: 'X', content_markdown: 'Y' })
  expect(forbidden.status).toBe(403)

  const created = await request(app)
    .post('/api/v1/admin/lessons')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      title: 'Lección 2: Fondo de emergencia',
      content_markdown: '# Fondo\nAhorra 3 meses.',
      prerequisite_lesson_id: lesson1.id,
    })
  expect(created.status).toBe(201)
  expect(created.body.status).toBe('DRAFT')

  const newId = created.body.id

  const hidden = await request(app)
    .get(`/api/v1/lessons/${newId}`)
    .set('Authorization', `Bearer ${learnerToken}`)
  expect(hidden.status).toBe(404)

  const circular = await request(app)
    .put(`/api/v1/admin/lessons/${lesson1.id}`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ title: 'Lección 1', content_markdown: '# Intro', prerequisite_lesson_id: newId })
  expect(circular.status).toBe(422)

  const edited = await request(app)
    .put(`/api/v1/admin/lessons/${newId}`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ title: 'Lección 2 editada', content_markdown: '# Nuevo', prerequisite_lesson_id: null })
  expect(edited.status).toBe(200)

  const published = await request(app)
    .patch(`/api/v1/admin/lessons/${newId}/publish`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ status: 'PUBLISHED' })
  expect(published.status).toBe(200)

  const visible = await request(app)
    .get(`/api/v1/lessons/${newId}`)
    .set('Authorization', `Bearer ${learnerToken}`)
  expect(visible.status).toBe(200)
  expect(visible.body.title).toBe('Lección 2 editada')
})
