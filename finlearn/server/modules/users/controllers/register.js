import { z } from 'zod'
import bcrypt from 'bcrypt'
import jwt from 'jsonwebtoken'
import { fieldErrors } from '../views/field-errors.js'
import { createUser } from '../models/users.js'
import { sessionView } from '../views/users.js'
import { JWT_SECRET, ACCESS_TOKEN_LIFETIME } from '../../../settings/env.js'

const registerSchema = z.object({
  email: z.email(),
  nickname: z.string(),
  password: z.string().min(8),
})

// POST /api/v1/auth/register (BR-01)
export async function register(req, res) {
  const parsed = registerSchema.safeParse(req.body)
  if (!parsed.success) {
    return res.status(400).json({ errors: fieldErrors(parsed.error) })
  }
  const { email, nickname, password } = parsed.data
  const passwordHash = await bcrypt.hash(password, 10)
  const user = await createUser({ email, nickname, passwordHash })
  const token = jwt.sign({ sub: user.id }, JWT_SECRET, { expiresIn: ACCESS_TOKEN_LIFETIME })
  res.status(201).json(sessionView(token, user))
}
