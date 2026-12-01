import crypto from 'node:crypto'
import { z } from 'zod'
import bcrypt from 'bcrypt'
import { and, eq, isNull } from 'drizzle-orm'
import { db } from '../../settings/db.js'
import { users, passwordResetTokens } from './schema.js'
import { fieldErrors } from './field-errors.js'
import { ApiError } from '../../middleware/errors.js'

const GENERIC_RESET_MESSAGE =
  'Si el correo está registrado, recibirás instrucciones en breve.'
const RESET_TOKEN_TTL_MS = 30 * 60 * 1000

const requestResetSchema = z.object({
  email: z.email(),
})

const confirmResetSchema = z.object({
  token: z.string().min(1),
  new_password: z.string().min(8),
})

// POST /api/v1/auth/password-reset/request (BR-04)
export async function requestPasswordReset(req, res) {
  const parsed = requestResetSchema.safeParse(req.body)
  if (!parsed.success) {
    return res.status(400).json({ errors: fieldErrors(parsed.error) })
  }

  const [user] = await db
    .select({ id: users.id, isActive: users.isActive })
    .from(users)
    .where(eq(users.email, parsed.data.email))

  if (user && user.isActive) {
    const token = crypto.randomBytes(32).toString('hex')
    const expiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MS)

    await db.transaction(async (tx) => {
      await tx
        .update(passwordResetTokens)
        .set({ usedAt: new Date() })
        .where(
          and(
            eq(passwordResetTokens.userId, user.id),
            isNull(passwordResetTokens.usedAt),
          ),
        )

      await tx.insert(passwordResetTokens).values({
        userId: user.id,
        token,
        expiresAt,
      })
    })
  }

  return res.status(200).json({ message: GENERIC_RESET_MESSAGE })
}

// POST /api/v1/auth/password-reset/confirm (BR-04, BR-05)
export async function confirmPasswordReset(req, res) {
  const parsed = confirmResetSchema.safeParse(req.body)
  if (!parsed.success) {
    return res.status(400).json({ errors: fieldErrors(parsed.error) })
  }

  const { token, new_password: newPassword } = parsed.data
  if (newPassword.trim().length < 8) {
    throw new ApiError(422, 'New password cannot consist only of whitespace (BR-05)')
  }

  const [record] = await db
    .select()
    .from(passwordResetTokens)
    .where(eq(passwordResetTokens.token, token))

  if (!record) {
    throw new ApiError(404, 'Password reset token not found')
  }

  if (record.usedAt !== null || record.expiresAt <= new Date()) {
    throw new ApiError(409, 'Password reset token has already been used or expired (BR-04)')
  }

  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.id, record.userId))

  if (!user) {
    throw new ApiError(404, 'User not found')
  }
  if (!user.isActive) {
    throw new ApiError(403, 'Account is deactivated')
  }

  const sameAsCurrent = await bcrypt.compare(newPassword, user.password)
  if (sameAsCurrent) {
    throw new ApiError(422, 'New password must be different from current password (BR-05)')
  }

  const passwordHash = await bcrypt.hash(newPassword, 10)

  await db.transaction(async (tx) => {
    await tx
      .update(users)
      .set({ password: passwordHash })
      .where(eq(users.id, user.id))

    await tx
      .update(passwordResetTokens)
      .set({ usedAt: new Date() })
      .where(eq(passwordResetTokens.id, record.id))
  })

  return res.status(200).json({ message: 'Contraseña actualizada correctamente.' })
}
