import { beforeAll, afterAll, beforeEach, describe, it, expect } from 'vitest'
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
let otherToken
let module1
let module2
let lesson1
let lesson2
let lesson3
let draftLesson
let quiz1
let quiz2
let quiz1Question
let quiz1Correct
let quiz1Wrong
let quiz2Question
let quiz2Option

const auth = (t = token) => ({ Authorization: `Bearer ${t}` })

beforeAll(async () => {
  await migrateToLatest()
})

beforeEach(async () => {
  await pool.query('DELETE FROM quiz_attempts')
  await pool.query('DELETE FROM user_lesson_starts')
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
  const reg2 = await request(app)
    .post('/api/v1/auth/register')
    .send({ email: 'other@unal.edu.co', nickname: 'beto', password: 'password123' })
  otherToken = reg2.body.token

  const [path] = await db
    .insert(learningPaths)
    .values({ title: 'Path', status: 'PUBLISHED', orderIndex: 1 })
    .returning()

  ;[module1, module2] = await db
    .insert(learningModules)
    .values([
      { learningPathId: path.id, title: 'Module 1', orderIndex: 1, status: 'PUBLISHED' },
      { learningPathId: path.id, title: 'Module 2', orderIndex: 2, status: 'PUBLISHED' },
    ])
    .returning()

  ;[lesson1] = await db
    .insert(lessons)
    .values({
      moduleId: module1.id,
      title: 'Lesson 1',
      contentMarkdown: '# One',
      estimatedMinutes: 2,
      orderIndex: 1,
      status: 'PUBLISHED',
    })
    .returning()
  ;[lesson2] = await db
    .insert(lessons)
    .values({
      moduleId: module1.id,
      title: 'Lesson 2',
      contentMarkdown: '# Two',
      estimatedMinutes: 3,
      orderIndex: 2,
      prerequisiteLessonId: lesson1.id,
      status: 'PUBLISHED',
    })
    .returning()
  ;[draftLesson] = await db
    .insert(lessons)
    .values({
      moduleId: module1.id,
      title: 'Draft lesson',
      contentMarkdown: 'hidden',
      orderIndex: 3,
      status: 'DRAFT',
    })
    .returning()
  ;[lesson3] = await db
    .insert(lessons)
    .values({
      moduleId: module2.id,
      title: 'Lesson 3',
      contentMarkdown: '# Three',
      estimatedMinutes: 4,
      orderIndex: 1,
      status: 'PUBLISHED',
    })
    .returning()

  ;[quiz1, quiz2] = await db
    .insert(quizzes)
    .values([
      { lessonId: lesson1.id, passingScore: 70 },
      { lessonId: lesson2.id, passingScore: 70 },
    ])
    .returning()

  ;[quiz1Question, quiz2Question] = await db
    .insert(quizQuestions)
    .values([
      { quizId: quiz1.id, prompt: 'Q1?', explanation: 'Because of Q1.', orderIndex: 1 },
      { quizId: quiz2.id, prompt: 'Q2?', explanation: 'Because of Q2.', orderIndex: 1 },
    ])
    .returning()

  ;[quiz1Correct, quiz1Wrong] = await db
    .insert(quizOptions)
    .values([
      { questionId: quiz1Question.id, text: 'Right', isCorrect: true },
      { questionId: quiz1Question.id, text: 'Wrong', isCorrect: false },
    ])
    .returning()
  ;[quiz2Option] = await db
    .insert(quizOptions)
    .values([{ questionId: quiz2Question.id, text: 'Only', isCorrect: true }])
    .returning()
})

afterAll(async () => {
  await pool.end()
})

async function listLessons(moduleId = module1.id) {
  const res = await request(app).get(`/api/v1/modules/${moduleId}/lessons`).set(auth())
  expect(res.status).toBe(200)
  return res.body
}

describe('lesson progress status (HU 3.1)', () => {
  it('moves a lesson from not started to in progress to completed', async () => {
    let list = await listLessons()
    expect(list.map((l) => l.progress_status)).toEqual(['NOT_STARTED', 'NOT_STARTED'])

    await request(app).get(`/api/v1/lessons/${lesson1.id}`).set(auth())
    list = await listLessons()
    expect(list[0]).toMatchObject({ id: lesson1.id, progress_status: 'IN_PROGRESS', is_completed: false })
    expect(list[1].progress_status).toBe('NOT_STARTED')

    await request(app).post(`/api/v1/lessons/${lesson1.id}/complete`).set(auth())
    list = await listLessons()
    expect(list[0]).toMatchObject({ progress_status: 'COMPLETED', is_completed: true })
  })

  it('keeps the progress after logging in again and does not share it between users', async () => {
    await request(app).get(`/api/v1/lessons/${lesson1.id}`).set(auth())

    const login = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'learner@unal.edu.co', password: 'password123' })
    const again = await request(app)
      .get(`/api/v1/modules/${module1.id}/lessons`)
      .set(auth(login.body.token))
    expect(again.body[0].progress_status).toBe('IN_PROGRESS')

    const other = await request(app)
      .get(`/api/v1/modules/${module1.id}/lessons`)
      .set(auth(otherToken))
    expect(other.body[0].progress_status).toBe('NOT_STARTED')
  })

  it('does not mark a locked lesson as started', async () => {
    const locked = await request(app).get(`/api/v1/lessons/${lesson2.id}`).set(auth())
    expect(locked.status).toBe(409)
    const list = await listLessons()
    expect(list[1]).toMatchObject({ is_locked: true, progress_status: 'NOT_STARTED' })
  })

  it('lists the lesson duration', async () => {
    const list = await listLessons()
    expect(list.map((l) => l.estimated_minutes)).toEqual([2, 3])
  })

  it('returns navigation data in the lesson detail', async () => {
    const first = await request(app).get(`/api/v1/lessons/${lesson1.id}`).set(auth())
    expect(first.body).toMatchObject({
      id: lesson1.id,
      module_id: module1.id,
      module_title: 'Module 1',
      path_title: 'Path',
      position_in_module: 1,
      lessons_in_module: 2,
      next_lesson_id: lesson2.id,
      is_completed: false,
      has_quiz: true,
    })

    await request(app).post(`/api/v1/lessons/${lesson1.id}/complete`).set(auth())
    const second = await request(app).get(`/api/v1/lessons/${lesson2.id}`).set(auth())
    expect(second.body).toMatchObject({ position_in_module: 2, next_lesson_id: null })
    const completed = await request(app).get(`/api/v1/lessons/${lesson1.id}`).set(auth())
    expect(completed.body.is_completed).toBe(true)
  })

  it('counts completed lessons per module in the learning paths', async () => {
    await request(app).post(`/api/v1/lessons/${lesson1.id}/complete`).set(auth())
    const res = await request(app).get('/api/v1/learning-paths').set(auth())
    const modules = res.body[0].modules
    expect(modules[0]).toMatchObject({ id: module1.id, lessons_total: 2, lessons_completed: 1 })
    expect(modules[1]).toMatchObject({ id: module2.id, lessons_total: 1, lessons_completed: 0 })
  })
})

describe('GET /users/me/next-lesson (HU 3.1)', () => {
  const next = async (t = token) => {
    const res = await request(app).get('/api/v1/users/me/next-lesson').set(auth(t))
    expect(res.status).toBe(200)
    return res.body.next_lesson
  }

  it('requires authentication', async () => {
    const res = await request(app).get('/api/v1/users/me/next-lesson')
    expect(res.status).toBe(401)
  })

  it('suggests the first lesson to a new learner', async () => {
    expect(await next()).toMatchObject({
      lesson_id: lesson1.id,
      module_id: module1.id,
      module_title: 'Module 1',
      position_in_module: 1,
      lessons_in_module: 2,
      progress_status: 'NOT_STARTED',
    })
  })

  it('suggests the lesson that was opened and left unfinished', async () => {
    await request(app).get(`/api/v1/lessons/${lesson1.id}`).set(auth())
    expect(await next()).toMatchObject({ lesson_id: lesson1.id, progress_status: 'IN_PROGRESS' })
  })

  it('advances through unlocked lessons and skips drafts', async () => {
    await request(app).post(`/api/v1/lessons/${lesson1.id}/complete`).set(auth())
    expect(await next()).toMatchObject({ lesson_id: lesson2.id, progress_status: 'NOT_STARTED' })

    await request(app).post(`/api/v1/lessons/${lesson2.id}/complete`).set(auth())
    const afterTwo = await next()
    expect(afterTwo.lesson_id).toBe(lesson3.id)
    expect(afterTwo.lesson_id).not.toBe(draftLesson.id)
  })

  it('returns null when everything is completed', async () => {
    for (const lesson of [lesson1, lesson2, lesson3]) {
      await request(app).post(`/api/v1/lessons/${lesson.id}/complete`).set(auth())
    }
    expect(await next()).toBeNull()
  })

  it('is independent per learner', async () => {
    await request(app).post(`/api/v1/lessons/${lesson1.id}/complete`).set(auth())
    expect((await next(otherToken)).lesson_id).toBe(lesson1.id)
  })
})

describe('XP reported by lessons and quizzes (BR-12)', () => {
  it('awards lesson XP only the first time a lesson is completed', async () => {
    const first = await request(app).post(`/api/v1/lessons/${lesson1.id}/complete`).set(auth())
    expect(first.body.xp_awarded).toBe(50)
    const second = await request(app).post(`/api/v1/lessons/${lesson1.id}/complete`).set(auth())
    expect(second.body).toMatchObject({ completed: true, xp_awarded: 0 })
  })

  it('awards quiz XP only on the first passing attempt', async () => {
    const answer = (optionId) => ({
      answers: [{ question_id: quiz1Question.id, selected_option_id: optionId }],
    })
    const post = (body) =>
      request(app).post(`/api/v1/quizzes/${quiz1.id}/attempts`).set(auth()).send(body)

    const failed = await post(answer(quiz1Wrong.id))
    expect(failed.status).toBe(201)
    expect(failed.body).toMatchObject({
      passed: false,
      xp_awarded: 0,
      passing_score: 70,
      correct_count: 0,
      total_questions: 1,
    })

    const passed = await post(answer(quiz1Correct.id))
    expect(passed.body).toMatchObject({ passed: true, xp_awarded: 40, correct_count: 1 })

    const repeated = await post(answer(quiz1Correct.id))
    expect(repeated.body).toMatchObject({ passed: true, xp_awarded: 0 })
  })

  it('reports the same XP the gamification endpoint adds up', async () => {
    const before = await request(app).get('/api/v1/users/me/gamification').set(auth())
    const complete = await request(app).post(`/api/v1/lessons/${lesson1.id}/complete`).set(auth())
    const attempt = await request(app)
      .post(`/api/v1/quizzes/${quiz1.id}/attempts`)
      .set(auth())
      .send({ answers: [{ question_id: quiz1Question.id, selected_option_id: quiz1Correct.id }] })
    const after = await request(app).get('/api/v1/users/me/gamification').set(auth())

    const earned = complete.body.xp_awarded + attempt.body.xp_awarded
    // Badges can add a bonus on top of the base XP, so the total is at least what the screens showed.
    expect(after.body.total_xp - before.body.total_xp).toBeGreaterThanOrEqual(earned)
  })
})

describe('POST /quizzes/:quizId/questions/:questionId/check (HU 3.2)', () => {
  const check = (quizId, questionId, body, t = token) =>
    request(app)
      .post(`/api/v1/quizzes/${quizId}/questions/${questionId}/check`)
      .set(auth(t))
      .send(body)

  it('says whether the answer is right and explains it', async () => {
    const right = await check(quiz1.id, quiz1Question.id, { selected_option_id: quiz1Correct.id })
    expect(right.status).toBe(200)
    expect(right.body).toEqual({
      question_id: quiz1Question.id,
      is_correct: true,
      correct_option_id: quiz1Correct.id,
      explanation: 'Because of Q1.',
    })

    const wrong = await check(quiz1.id, quiz1Question.id, { selected_option_id: quiz1Wrong.id })
    expect(wrong.body).toMatchObject({
      is_correct: false,
      correct_option_id: quiz1Correct.id,
      explanation: 'Because of Q1.',
    })
  })

  it('does not store anything', async () => {
    await check(quiz1.id, quiz1Question.id, { selected_option_id: quiz1Correct.id })
    const { rows } = await pool.query('SELECT COUNT(*)::int AS n FROM quiz_attempts')
    expect(rows[0].n).toBe(0)
  })

  it('rejects a missing token, a bad body and foreign ids', async () => {
    const noAuth = await request(app)
      .post(`/api/v1/quizzes/${quiz1.id}/questions/${quiz1Question.id}/check`)
      .send({ selected_option_id: quiz1Correct.id })
    expect(noAuth.status).toBe(401)

    const badBody = await check(quiz1.id, quiz1Question.id, {})
    expect(badBody.status).toBe(400)
    expect(badBody.body.errors.selected_option_id).toBeDefined()

    const wrongQuiz = await check(quiz1.id, quiz2Question.id, { selected_option_id: quiz2Option.id })
    expect(wrongQuiz.status).toBe(404)

    const foreignOption = await check(quiz1.id, quiz1Question.id, { selected_option_id: quiz2Option.id })
    expect(foreignOption.status).toBe(422)

    const missingQuiz = await check(999999, quiz1Question.id, { selected_option_id: quiz1Correct.id })
    expect(missingQuiz.status).toBe(404)
  })

  it('respects the lesson prerequisite (BR-09)', async () => {
    const locked = await check(quiz2.id, quiz2Question.id, { selected_option_id: quiz2Option.id })
    expect(locked.status).toBe(409)

    await request(app).post(`/api/v1/lessons/${lesson1.id}/complete`).set(auth())
    const unlocked = await check(quiz2.id, quiz2Question.id, { selected_option_id: quiz2Option.id })
    expect(unlocked.status).toBe(200)
  })
})
