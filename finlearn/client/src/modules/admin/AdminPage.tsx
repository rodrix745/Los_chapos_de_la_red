import { useEffect, useState } from "react"
import { AppHeader } from "../../components/AppHeader"
import { profileService } from "../home/services/profile-service"
import {
  listAdminUsers,
  updateUserRole,
  updateUserStatus,
  type AdminUser,
} from "./services/admin-service"
import { serverErrorMessage } from "../account/models/errors"

export function AdminPage() {
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null)
  const [users, setUsers] = useState<AdminUser[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<number | null>(null)

  useEffect(() => {
    Promise.allSettled([profileService(), listAdminUsers()]).then(
      ([profileResult, usersResult]) => {
        setIsAdmin(profileResult.status === "fulfilled" && profileResult.value.role === "admin")
        if (usersResult.status === "fulfilled") setUsers(usersResult.value)
        else setError(serverErrorMessage(usersResult.reason, "Could not load the registered users."))
      }
    )
  }, [])

  async function handleRoleChange(user: AdminUser, role: string) {
    if (role === user.role) return
    setBusyId(user.id)
    setError(null)
    try {
      const updated = await updateUserRole(user.id, role)
      setUsers((prev) => prev?.map((u) => (u.id === updated.id ? updated : u)) ?? null)
    } catch (err) {
      setError(serverErrorMessage(err, "Could not update the role."))
    } finally {
      setBusyId(null)
    }
  }

  async function handleStatusToggle(user: AdminUser) {
    setBusyId(user.id)
    setError(null)
    try {
      const updated = await updateUserStatus(user.id, !user.is_active)
      setUsers((prev) => prev?.map((u) => (u.id === updated.id ? updated : u)) ?? null)
    } catch (err) {
      setError(serverErrorMessage(err, "Could not update the status."))
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="app-page">
      <AppHeader />
      <main className="budget-page">
        <p className="auth-eyebrow">Admin panel</p>
        <h1 className="budget-title">Registered users.</h1>
        <p className="budget-lead">
          Manage roles and account status. Only admins can access this panel.
        </p>

        {isAdmin === false && (
          <div className="learn-card">
            <p className="auth-form-error" role="alert">
              You do not have access to this panel.
            </p>
          </div>
        )}

        {isAdmin && (
          <section className="learn-card" aria-labelledby="admin-users-title">
            <h2 id="admin-users-title" className="budget-card-title">Users</h2>
            {error && <p className="auth-form-error" role="alert">{error}</p>}
            {!users && !error && <p className="budget-meta" role="status">Loading…</p>}
            {users && users.length === 0 && (
              <p className="budget-meta">No users are registered yet.</p>
            )}
            {users && users.length > 0 && (
              <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: 12 }}>
                {users.map((user) => (
                  <UserRow
                    key={user.id}
                    user={user}
                    busy={busyId === user.id}
                    onRoleChange={(role) => void handleRoleChange(user, role)}
                    onToggleStatus={() => void handleStatusToggle(user)}
                  />
                ))}
              </ul>
            )}
          </section>
        )}
      </main>
    </div>
  )
}

const SELECT_STYLE = {
  height: 44,
  padding: "8px 12px",
  border: "1px solid var(--finlearn-line)",
  borderRadius: 10,
  background: "white",
  color: "var(--finlearn-ink)",
  fontSize: 14,
} as const

function UserRow({
  user,
  busy,
  onRoleChange,
  onToggleStatus,
}: {
  user: AdminUser
  busy: boolean
  onRoleChange: (role: string) => void
  onToggleStatus: () => void
}) {
  return (
    <li
      className="learn-card"
      style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 12, padding: 16 }}
    >
      <div style={{ flex: 1, minWidth: 220 }}>
        <p style={{ margin: 0, fontWeight: 700 }}>{user.nickname}</p>
        <p className="budget-meta" style={{ margin: 0 }}>{user.email}</p>
      </div>
      <select
        aria-label={`Role for ${user.nickname}`}
        value={user.role}
        disabled={busy}
        style={SELECT_STYLE}
        onChange={(e) => onRoleChange(e.target.value)}
      >
        <option value="player">Player</option>
        <option value="admin">Admin</option>
      </select>
      <button type="button" className="budget-secondary" disabled={busy} onClick={onToggleStatus}>
        {user.is_active ? "Deactivate" : "Activate"}
      </button>
      <span style={{ fontSize: 13, fontWeight: 700, color: user.is_active ? "#2f6b1e" : "#8b2a23" }}>
        {user.is_active ? "Active" : "Inactive"}
      </span>
    </li>
  )
}
