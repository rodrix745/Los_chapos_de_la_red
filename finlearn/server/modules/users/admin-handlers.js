import { and, asc, eq } from 'drizzle-orm'
import { db } from '../../settings/db.js'
import { ApiError } from '../../middleware/errors.js'
import { users } from './schema.js'

function parsePositiveInt(raw, label) {
  if (!/^\d+$/.test(String(raw)) || Number(raw) <= 0) {
    throw new ApiError(400, `Invalid ${label}`)
  }
  return Number(raw)
}

function normalizeRole(rawRole) {
  if (rawRole === 'ADMIN' || rawRole === 'admin') return 'admin'
  if (rawRole === 'LEARNER' || rawRole === 'player') return 'player'
  return null
}

function formatAdminUser(row) {
  return {
    id: row.id,
    email: row.email,
    nickname: row.nickname,
    role: row.role,
    is_active: row.isActive,
  }
}

// GET /api/v1/admin/users (BR-03, BR-05)
export async function listAdminUsers(req, res) {
  const conditions = []

  if (req.query.role !== undefined) {
    const normalized = normalizeRole(String(req.query.role))
    if (!normalized) {
      throw new ApiError(400, 'Invalid role filter')
    }
    conditions.push(eq(users.role, normalized))
  }

  if (req.query.is_active !== undefined) {
    const rawActive = String(req.query.is_active)
    if (rawActive !== 'true' && rawActive !== 'false') {
      throw new ApiError(400, 'Invalid is_active filter')
    }
    conditions.push(eq(users.isActive, rawActive === 'true'))
  }

  const rows = await db
    .select({
      id: users.id,
      email: users.email,
      nickname: users.nickname,
      role: users.role,
      isActive: users.isActive,
    })
    .from(users)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(asc(users.id))

  return res.status(200).json(rows.map(formatAdminUser))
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

  const [updated] = await db
    .update(users)
    .set({ role: normalizedRole })
    .where(eq(users.id, userId))
    .returning({
      id: users.id,
      email: users.email,
      nickname: users.nickname,
      role: users.role,
      isActive: users.isActive,
    })

  if (!updated) {
    throw new ApiError(404, 'User not found')
  }

  return res.status(200).json(formatAdminUser(updated))
}

// PATCH /api/v1/admin/users/:userId/status (BR-06)
export async function updateAdminUserStatus(req, res) {
  const userId = parsePositiveInt(req.params.userId, 'userId')
  const isActive = req.body?.is_active

  if (typeof isActive !== 'boolean') {
    return res.status(400).json({ errors: { is_active: 'is_active must be a boolean' } })
  }

  const [updated] = await db
    .update(users)
    .set({ isActive })
    .where(eq(users.id, userId))
    .returning({
      id: users.id,
      email: users.email,
      nickname: users.nickname,
      role: users.role,
      isActive: users.isActive,
    })

  if (!updated) {
    throw new ApiError(404, 'User not found')
  }

  return res.status(200).json(formatAdminUser(updated))
}
