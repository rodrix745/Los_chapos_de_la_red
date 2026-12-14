import { z } from 'zod'
import { fieldErrors } from '../views/field-errors.js'
import { issuePasswordResetToken, applyPasswordReset } from '../models/users.js'
import { messageView } from '../views/users.js'
import { ApiError } from '../../../middleware/errors.js'

const GENERIC_RESET_MESSAGE =
  'Si el correo está registrado, recibirás instrucciones en breve.'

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

  await issuePasswordResetToken(parsed.data.email)

  return res.status(200).json(messageView(GENERIC_RESET_MESSAGE))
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

  await applyPasswordReset(token, newPassword)

  return res.status(200).json(messageView('Contraseña actualizada correctamente.'))
}
