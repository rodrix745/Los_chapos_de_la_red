import { api } from "../../../api"

// Admin-only endpoints; the server enforces requireRole('admin') (403 otherwise).
export type AdminUser = {
  id: number
  email: string
  nickname: string
  role: string
  is_active: boolean
}

export function listAdminUsers(signal?: AbortSignal) {
  return api<AdminUser[]>("/admin/users", { signal })
}

export function updateUserRole(userId: number, role: string) {
  return api<AdminUser>(`/admin/users/${userId}/role`, {
    method: "PATCH",
    body: { role },
  })
}

export function updateUserStatus(userId: number, isActive: boolean) {
  return api<AdminUser>(`/admin/users/${userId}/status`, {
    method: "PATCH",
    body: { is_active: isActive },
  })
}
