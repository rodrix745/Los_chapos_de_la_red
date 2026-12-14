import { fieldErrors } from '../views/field-errors.js'
import {
  listUsers,
  normalizeRole,
  updateUserRole,
  updateUserStatus,
} from '../models/users.js'
import { adminUserView } from '../views/users.js'
import { ApiError } from '../../../middleware/errors.js'

function parsePositiveInt(raw, label) {
  if (!/^\d+$/.test(String(raw)) || Number(raw) <= 0) {
    throw new ApiError(400, `Invalid ${label}`)
  }
  return Number(raw)
}

// GET /api/v1/admin/users (BR-03, BR-05)
export async function listAdminUsers(req, res) {
  let role
  let isActive

  if (req.query.role !== undefined) {
    role = normalizeRole(String(req.query.role))
    if (!role) {
      throw new ApiError(400, 'Invalid role filter')
    }
  }

  if (req.query.is_active !== undefined) {
    const rawActive = String(req.query.is_active)
    if (rawActive !== 'true' && rawActive !== 'false') {
      throw new ApiError(400, 'Invalid is_active filter')
    }
    isActive = rawActive === 'true'
  }

  const rows = await listUsers({ role, isActive })
  return res.status(200).json(rows.map(adminUserView))
}

// PATCH /api/v1/admin/users/:userId/role (BR-03)
export async function updateAdminUserRole(req, res) {
  const userId = parsePositiveInt(req.params.userId, 'userId')
  const rawRole = req.body?.role

  if (typeof rawRole !== 'string') {
    return res.status(400).json({ errors: { role: 'Role is required' } })
  }

  const normalizedRole = normalizeRole(rawRole)
  if (!normalizedRole) {
    throw new ApiError(422, 'Role must be LEARNER or ADMIN')
  }

  const updated = await updateUserRole(userId, normalizedRole)
  if (!updated) {
    throw new ApiError(404, 'User not found')
  }

  return res.status(200).json(adminUserView(updated))
}

// PATCH /api/v1/admin/users/:userId/status (BR-06)
export async function updateAdminUserStatus(req, res) {
  const userId = parsePositiveInt(req.params.userId, 'userId')
  const isActive = req.body?.is_active

  if (typeof isActive !== 'boolean') {
    return res.status(400).json({ errors: { is_active: 'is_active must be a boolean' } })
  }

  const updated = await updateUserStatus(userId, isActive)
  if (!updated) {
    throw new ApiError(404, 'User not found')
  }

  return res.status(200).json(adminUserView(updated))
}
