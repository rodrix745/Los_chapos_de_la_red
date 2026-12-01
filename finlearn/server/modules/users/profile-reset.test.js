import { beforeAll, afterAll, beforeEach, it, expect } from 'vitest'
import request from 'supertest'
import { createApp } from '../../app.js'
import { pool, migrateToLatest } from '../../settings/db.js'

const app = createApp()
let token
let userId

beforeAll(async () => {
  await migrateToLatest()
})

beforeEach(async () => {
  await pool.query('DELETE FROM password_reset_tokens')
  await pool.query('DELETE FROM users')

  const reg = await request(app)
    .post('/api/v1/auth/register')
    .send({ email: 'ana.profile@unal.edu.co', nickname: 'Ana Gomez', password: 'password123' })
  token = reg.body.token
  userId = reg.body.user.id
})

afterAll(async () => {
  await pool.end()
})

it('updates own profile name (BR-03) and changes password validating current password (BR-05)', async () => {
  const invalidName = await request(app)
    .patch('/api/v1/users/me')
    .set('Authorization', `Bearer ${token}`)
    .send({ full_name: 'A' })
  expect(invalidName.status).toBe(422)

  const patchProfile = await request(app)
    .patch('/api/v1/users/me')
    .set('Authorization', `Bearer ${token}`)
    .send({ full_name: 'Ana María Gómez' })
  expect(patchProfile.status).toBe(200)
  expect(patchProfile.body).toMatchObject({
    id: userId,
    nickname: 'Ana María Gómez',
    full_name: 'Ana María Gómez',
  })

  // Wrong current password -> 401
  const wrongCurrent = await request(app)
    .patch('/api/v1/users/me/password')
    .set('Authorization', `Bearer ${token}`)
    .send({ current_password: 'wrong-password', new_password: 'newpassword456' })
  expect(wrongCurrent.status).toBe(401)

  // Same password -> 422
  const samePass = await request(app)
    .patch('/api/v1/users/me/password')
    .set('Authorization', `Bearer ${token}`)
    .send({ current_password: 'password123', new_password: 'password123' })
  expect(samePass.status).toBe(422)

  // Valid password update -> 200 and login works with new password
  const okChange = await request(app)
    .patch('/api/v1/users/me/password')
    .set('Authorization', `Bearer ${token}`)
    .send({ current_password: 'password123', new_password: 'newpassword456' })
  expect(okChange.status).toBe(200)

  const loginNew = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: 'ana.profile@unal.edu.co', password: 'newpassword456' })
  expect(loginNew.status).toBe(200)
})

it('handles single-use password reset flow without revealing account existence (BR-04, BR-05)', async () => {
  // Unknown email still returns generic 200
  const unknownReq = await request(app)
    .post('/api/v1/auth/password-reset/request')
    .send({ email: 'no-existe@unal.edu.co' })
  expect(unknownReq.status).toBe(200)

  // Registered email creates a single-use token
  const knownReq = await request(app)
    .post('/api/v1/auth/password-reset/request')
    .send({ email: 'ana.profile@unal.edu.co' })
  expect(knownReq.status).toBe(200)
  expect(knownReq.body.message).toBe(unknownReq.body.message)

  const { rows } = await pool.query(
    'SELECT token FROM password_reset_tokens WHERE user_id = $1 AND used_at IS NULL',
    [userId],
  )
  expect(rows).toHaveLength(1)
  const resetToken = rows[0].token

  // Unknown token -> 404
  const notFoundConfirm = await request(app)
    .post('/api/v1/auth/password-reset/confirm')
    .send({ token: 'non-existent-token', new_password: 'resetpassword789' })
  expect(notFoundConfirm.status).toBe(404)

  // Valid confirm -> 200
  const confirmOk = await request(app)
    .post('/api/v1/auth/password-reset/confirm')
    .send({ token: resetToken, new_password: 'resetpassword789' })
  expect(confirmOk.status).toBe(200)

  // Reusing same token -> 409 (BR-04)
  const reuseConfirm = await request(app)
    .post('/api/v1/auth/password-reset/confirm')
    .send({ token: resetToken, new_password: 'anotherpassword999' })
  expect(reuseConfirm.status).toBe(409)

  // Login succeeds with reset password
  const loginAfterReset = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: 'ana.profile@unal.edu.co', password: 'resetpassword789' })
  expect(loginAfterReset.status).toBe(200)
})
