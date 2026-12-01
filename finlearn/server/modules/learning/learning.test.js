import { beforeAll, afterAll, beforeEach, it, expect } from 'vitest'
import request from 'supertest'
import { createApp } from '../../app.js'
import { db, pool, migrateToLatest } from '../../settings/db.js'
import {
  learningPaths,
  learningModules,
  lessons,
  quizzes,
  quizQuestions,
  quizOptions,
} from './schema.js'

const app = createApp()

let token
let publishedPath
let publishedModule
let lesson1
let lesson2
let draftLesson
let quiz1
let q1OptCorrect
let q1OptWrong

beforeAll(async () => {
  await migrateToLatest()
})

beforeEach(async () => {
  await pool.query('DELETE FROM quiz_attempts')
  await pool.query('DELETE FROM user_lesson_progress')
  await pool.query('DELETE FROM quiz_options')
  await pool.query('DELETE FROM quiz_questions')
  await pool.query('DELETE FROM quizzes')
  await pool.query('DELETE FROM lessons')
  await pool.query('DELETE FROM modules')
  await pool.query('DELETE FROM learning_paths')
  await pool.query('DELETE FROM users')

  const reg = await request(app)
    .post('/api/v1/auth/register')
    .send({ email: 'learner@unal.edu.co', nickname: 'ana', password: 'password123' })
  token = reg.body.token

  ;[publishedPath] = await db
    .insert(learningPaths)
    .values({
      title: 'Finanzas Personales Básicas',
      description: 'Fundamentos de ahorro y presupuesto',
      status: 'PUBLISHED',
      orderIndex: 1,
    })
    .returning()

  await db.insert(learningPaths).values({
    title: 'Ruta en Borrador',
    description: 'No visible',
    status: 'DRAFT',
    orderIndex: 2,
  })

  ;[publishedModule] = await db
    .insert(learningModules)
    .values({
      learningPathId: publishedPath.id,
      title: 'Módulo 1: Tu primer presupuesto',
      orderIndex: 1,
      status: 'PUBLISHED',
    })
    .returning()

  await db.insert(learningModules).values({
    learningPathId: publishedPath.id,
    title: 'Módulo Borrador',
    orderIndex: 2,
    status: 'DRAFT',
  })

  ;[lesson1] = await db
    .insert(lessons)
    .values({
      moduleId: publishedModule.id,
      title: 'Lección 1: Ingresos y gastos',
      contentMarkdown: '# Ingresos\nAprende a clasificar tus ingresos.',
      estimatedMinutes: 4,
      orderIndex: 1,
      prerequisiteLessonId: null,
      status: 'PUBLISHED',
    })
    .returning()

  ;[lesson2] = await db
    .insert(lessons)
    .values({
      moduleId: publishedModule.id,
      title: 'Lección 2: Regla 50/30/20',
      contentMarkdown: '# Regla 50/30/20\nDivide tus ingresos.',
      estimatedMinutes: 6,
      orderIndex: 2,
      prerequisiteLessonId: lesson1.id,
      status: 'PUBLISHED',
    })
    .returning()

  ;[draftLesson] = await db
    .insert(lessons)
    .values({
      moduleId: publishedModule.id,
      title: 'Lección Borrador',
      contentMarkdown: 'Contenido oculto',
      estimatedMinutes: 3,
      orderIndex: 3,
      prerequisiteLessonId: null,
      status: 'DRAFT',
    })
    .returning()

  ;[quiz1] = await db
    .insert(quizzes)
    .values({ lessonId: lesson1.id, passingScore: 70 })
    .returning()

  const [question] = await db
    .insert(quizQuestions)
    .values({
      quizId: quiz1.id,
      prompt: '¿Qué es un gasto fijo?',
      explanation: 'Un gasto fijo mantiene un valor constante cada mes, como el arriendo.',
      orderIndex: 1,
    })
    .returning()

  ;[q1OptCorrect, q1OptWrong] = await db
    .insert(quizOptions)
    .values([
      { questionId: question.id, text: 'El arriendo mensual', isCorrect: true },
      { questionId: question.id, text: 'Un antojo ocasional', isCorrect: false },
    ])
    .returning()
})

afterAll(async () => {
  await pool.end()
})

it('GET /learning-paths returns only published paths and modules (BR-15)', async () => {
  const res = await request(app)
    .get('/api/v1/learning-paths')
    .set('Authorization', `Bearer ${token}`)

  expect(res.status).toBe(200)
  expect(res.body).toHaveLength(1)
  expect(res.body[0].title).toBe('Finanzas Personales Básicas')
  expect(res.body[0].modules).toHaveLength(1)
  expect(res.body[0].modules[0].title).toBe('Módulo 1: Tu primer presupuesto')
})

it('enforces prerequisites (BR-09) and hides drafts (BR-15) across lesson endpoints', async () => {
  const listBefore = await request(app)
    .get(`/api/v1/modules/${publishedModule.id}/lessons`)
    .set('Authorization', `Bearer ${token}`)

  expect(listBefore.status).toBe(200)
  expect(listBefore.body).toHaveLength(2)
  expect(listBefore.body[0]).toMatchObject({
    id: lesson1.id,
    is_locked: false,
    is_completed: false,
  })
  expect(listBefore.body[1]).toMatchObject({
    id: lesson2.id,
    prerequisite_lesson_id: lesson1.id,
    is_locked: true,
    is_completed: false,
  })

  // Draft lesson returns 404
  const draftRes = await request(app)
    .get(`/api/v1/lessons/${draftLesson.id}`)
    .set('Authorization', `Bearer ${token}`)
  expect(draftRes.status).toBe(404)

  // Locked lesson returns 409 on read and complete
  const lockedRead = await request(app)
    .get(`/api/v1/lessons/${lesson2.id}`)
    .set('Authorization', `Bearer ${token}`)
  expect(lockedRead.status).toBe(409)

  const lockedComplete = await request(app)
    .post(`/api/v1/lessons/${lesson2.id}/complete`)
    .set('Authorization', `Bearer ${token}`)
  expect(lockedComplete.status).toBe(409)

  // Complete lesson 1
  const complete1 = await request(app)
    .post(`/api/v1/lessons/${lesson1.id}/complete`)
    .set('Authorization', `Bearer ${token}`)
  expect(complete1.status).toBe(200)
  expect(complete1.body).toMatchObject({ lesson_id: lesson1.id, completed: true })

  // Lesson 2 is now unlocked
  const unlockedRead = await request(app)
    .get(`/api/v1/lessons/${lesson2.id}`)
    .set('Authorization', `Bearer ${token}`)
  expect(unlockedRead.status).toBe(200)
  expect(unlockedRead.body.has_quiz).toBe(false)
})

it('serves quiz without leaking answers, grades attempts (BR-10) and reports progress (HU 3.8)', async () => {
  const quizRes = await request(app)
    .get(`/api/v1/lessons/${lesson1.id}/quiz`)
    .set('Authorization', `Bearer ${token}`)

  expect(quizRes.status).toBe(200)
  expect(quizRes.body.questions[0].options[0].isCorrect).toBeUndefined()

  const questionId = quizRes.body.questions[0].id
  const attemptRes = await request(app)
    .post(`/api/v1/quizzes/${quiz1.id}/attempts`)
    .set('Authorization', `Bearer ${token}`)
    .send({
      answers: [{ question_id: questionId, selected_option_id: q1OptWrong.id }],
    })

  expect(attemptRes.status).toBe(201)
  expect(attemptRes.body).toMatchObject({
    quiz_id: quiz1.id,
    score_percentage: 0,
    passed: false,
  })
  expect(attemptRes.body.feedback[0]).toMatchObject({
    question_id: questionId,
    is_correct: false,
    correct_option_id: q1OptCorrect.id,
  })

  await request(app)
    .post(`/api/v1/lessons/${lesson1.id}/complete`)
    .set('Authorization', `Bearer ${token}`)

  const progressRes = await request(app)
    .get('/api/v1/users/me/progress')
    .set('Authorization', `Bearer ${token}`)

  expect(progressRes.status).toBe(200)
  expect(progressRes.body).toMatchObject({
    completed_lessons_count: 1,
    total_published_lessons: 2,
    completion_percentage: 50,
  })
  expect(progressRes.body.recent_quiz_attempts).toHaveLength(1)
})
