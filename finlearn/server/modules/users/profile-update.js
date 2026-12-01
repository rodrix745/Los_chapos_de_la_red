import { z } from 'zod'
import bcrypt from 'bcrypt'
import { eq } from 'drizzle-orm'
import { db } from '../../settings/db.js'
import { users } from './schema.js'
import { fieldErrors } from './field-errors.js'
import { ApiError } from '../../middleware/errors.js'

const updateProfileSchema = z
  .object({
    full_name: z.string().optional(),
    nickname: z.string().optional(),
  })
  .refine((data) => data.full_name !== undefined || data.nickname !== undefined, {
    message: 'full_name or nickname is required',
    path: ['full_name'],
  })

const changePasswordSchema = z.object({
  current_password: z.string().min(1),
  new_password: z.string().min(8),
})

// PATCH /api/v1/users/me (BR-03)
export async function updateProfile(req, res) {
  const parsed = updateProfileSchema.safeParse(req.body)
  if (!parsed.success) {
    return res.status(400).json({ errors: fieldErrors(parsed.error) })
  }

  const rawName = parsed.data.full_name ?? parsed.data.nickname
  const trimmedName = rawName.trim()
  if (trimmedName.length < 2) {
    throw new ApiError(422, 'Name must be at least 2 characters long (BR-03)')
  }

  const [updated] = await db
    .update(users)
    .set({ nickname: trimmedName })
    .where(eq(users.id, req.user.id))
    .returning({
      id: users.id,
      email: users.email,
      nickname: users.nickname,
      role: users.role,
      isActive: users.isActive,
    })

  return res.status(200).json({
    id: updated.id,
    email: updated.email,
    nickname: updated.nickname,
    full_name: updated.nickname,
    role: updated.role,
    is_active: updated.isActive,
  })
}

// PATCH /api/v1/users/me/password (BR-05)
export async function changePassword(req, res) {
  const parsed = changePasswordSchema.safeParse(req.body)
  if (!parsed.success) {
    return res.status(400).json({ errors: fieldErrors(parsed.error) })
  }

  const { current_password: currentPassword, new_password: newPassword } = parsed.data
  if (newPassword.trim().length < 8) {
    throw new ApiError(422, 'New password cannot consist only of whitespace (BR-05)')
  }

  const [user] = await db
    .select({ id: users.id, password: users.password })
    .from(users)
    .where(eq(users.id, req.user.id))

  const matches = user ? await bcrypt.compare(currentPassword, user.password) : false
  if (!matches) {
    throw new ApiError(401, 'Current password is incorrect')
  }

  if (currentPassword === newPassword) {
    throw new ApiError(422, 'New password must be different from current password (BR-05)')
  }

  const passwordHash = await bcrypt.hash(newPassword, 10)
  await db
    .update(users)
    .set({ password: passwordHash })
    .where(eq(users.id, req.user.id))

  return res.status(200).json({ message: 'Contraseña actualizada correctamente.' })
}
