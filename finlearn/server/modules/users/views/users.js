// Users views: shape API responses. No queries, no business rules.
export function sessionView(token, user) {
  return {
    token,
    user: { id: user.id, email: user.email, nickname: user.nickname, role: user.role },
  }
}

// GET /api/v1/users/me responds with the authenticated row as-is (existing contract).
export function profileView(user) {
  return user
}

// PATCH /api/v1/users/me (BR-03): `full_name` mirrors the nickname.
export function profileUpdateView(updated) {
  return {
    id: updated.id,
    email: updated.email,
    nickname: updated.nickname,
    full_name: updated.nickname,
    role: updated.role,
    is_active: updated.isActive,
  }
}

export function messageView(message) {
  return { message }
}

// Admin user shape shared by GET /admin/users and the admin PATCHes.
export function adminUserView(row) {
  return {
    id: row.id,
    email: row.email,
    nickname: row.nickname,
    role: row.role,
    is_active: row.isActive,
  }
}
