// Users model: data access and user rules. No HTTP or response shaping here.
import crypto from 'node:crypto'
import bcrypt from 'bcrypt'
import { and, asc, eq, isNull } from 'drizzle-orm'
import { db } from '../../../settings/db.js'
import { ApiError } from '../../../middleware/errors.js'
import { users, passwordResetTokens } from '../schema.js'

const RESET_TOKEN_TTL_MS = 30 * 60 * 1000

// POST /api/v1/auth/register (BR-01)
export async function createUser({ email, nickname, passwordHash }) {
  try {
    const [user] = await db
      .insert(users)
      .values({ email, nickname, password: passwordHash })
      .returning({ id: users.id, email: users.email, nickname: users.nickname, role: users.role })
    return user
  } catch (err) {
    // Drizzle wraps the pg error, so the unique-violation code may sit in the cause.
    if (err.code === '23505' || err.cause?.code === '23505') {
      throw new ApiError(409, 'That email is already registered')
    }
    throw err
  }
}

// Returns the row or undefined; never throws for a missing user.
export async function findUserByEmail(email) {
  const [user] = await db.select().from(users).where(eq(users.email, email))
  return user
}

// POST /api/v1/auth/login: credential check and account status rule (BR-02).
export async function authenticate(email, password) {
  const user = await findUserByEmail(email)
  const passwordMatches = user ? await bcrypt.compare(password, user.password) : false
  if (!passwordMatches) {
    throw new ApiError(401, 'Wrong email or password')
  }
  if (!user.isActive) {
    throw new ApiError(403, 'Account is deactivated')
  }
  return user
}

// PATCH /api/v1/users/me (BR-03). Returns the updated row or undefined.
export async function updateUserNickname(userId, nickname) {
  const [updated] = await db
    .update(users)
    .set({ nickname })
    .where(eq(users.id, userId))
    .returning({
      id: users.id,
      email: users.email,
      nickname: users.nickname,
      role: users.role,
      isActive: users.isActive,
    })
  return updated
}

// PATCH /api/v1/users/me/password (BR-05): full rule chain, in contract order.
export async function changeUserPassword(userId, currentPassword, newPassword) {
  const [user] = await db
    .select({ id: users.id, password: users.password })
    .from(users)
    .where(eq(users.id, userId))

  const matches = user ? await bcrypt.compare(currentPassword, user.password) : false
  if (!matches) {
    throw new ApiError(401, 'Current password is incorrect')
  }

  if (currentPassword === newPassword) {
    throw new ApiError(422, 'New password must be different from current password (BR-05)')
  }

  const passwordHash = await bcrypt.hash(newPassword, 10)
  await db.update(users).set({ password: passwordHash }).where(eq(users.id, userId))
}

// POST /api/v1/auth/password-reset/request (BR-04): only active users get a token;
// the response is intentionally identical whether or not the email exists.
export async function issuePasswordResetToken(email) {
  const [user] = await db
    .select({ id: users.id, isActive: users.isActive })
    .from(users)
    .where(eq(users.email, email))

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
}

// POST /api/v1/auth/password-reset/confirm (BR-04, BR-05): checks in contract order.
export async function applyPasswordReset(token, newPassword) {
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

  const [user] = await db.select().from(users).where(eq(users.id, record.userId))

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
}

// Maps the role values accepted by the API to the stored role ('player' | 'admin').
export function normalizeRole(rawRole) {
  if (rawRole === 'ADMIN' || rawRole === 'admin') return 'admin'
  if (rawRole === 'LEARNER' || rawRole === 'player') return 'player'
  return null
}

// GET /api/v1/admin/users: optional role/is_active filters (BR-03, BR-05).
export async function listUsers({ role, isActive } = {}) {
  const conditions = []
  if (role !== undefined) conditions.push(eq(users.role, role))
  if (isActive !== undefined) conditions.push(eq(users.isActive, isActive))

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

  return rows
}

// PATCH /api/v1/admin/users/:userId/role (BR-03). Returns the row or undefined.
export async function updateUserRole(userId, normalizedRole) {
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
  return updated
}

// PATCH /api/v1/admin/users/:userId/status (BR-06). Returns the row or undefined.
export async function updateUserStatus(userId, isActive) {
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
  return updated
}
