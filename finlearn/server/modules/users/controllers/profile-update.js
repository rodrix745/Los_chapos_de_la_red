import { z } from 'zod'
import { fieldErrors } from '../views/field-errors.js'
import { updateUserNickname, changeUserPassword } from '../models/users.js'
import { profileUpdateView, messageView } from '../views/users.js'
import { ApiError } from '../../../middleware/errors.js'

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

  const updated = await updateUserNickname(req.user.id, trimmedName)
  // Unreachable in practice: requireAuth just loaded this row.
  if (!updated) throw new Error('Authenticated user row not found')

  return res.status(200).json(profileUpdateView(updated))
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

  await changeUserPassword(req.user.id, currentPassword, newPassword)

  return res.status(200).json(messageView('Contraseña actualizada correctamente.'))
}
