import { z } from 'zod'
import jwt from 'jsonwebtoken'
import { fieldErrors } from '../views/field-errors.js'
import { authenticate } from '../models/users.js'
import { sessionView } from '../views/users.js'
import { JWT_SECRET, ACCESS_TOKEN_LIFETIME } from '../../../settings/env.js'

const loginSchema = z.object({
  email: z.string().min(1),
  password: z.string().min(1),
})

// POST /api/v1/auth/login (BR-02): presence-only validation; the generic 401
// never reveals whether the email exists.
export async function login(req, res) {
  const parsed = loginSchema.safeParse(req.body)
  if (!parsed.success) {
    return res.status(400).json({ errors: fieldErrors(parsed.error) })
  }
  const user = await authenticate(parsed.data.email, parsed.data.password)
  const token = jwt.sign({ sub: user.id }, JWT_SECRET, { expiresIn: ACCESS_TOKEN_LIFETIME })
  res.status(200).json(sessionView(token, user))
}
