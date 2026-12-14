import { useEffect, useState, type FormEvent } from "react"
import { Link } from "@tanstack/react-router"
import { AppHeader } from "../../components/AppHeader"
import { profileService, type Profile } from "../home/services/profile-service"
import {
  changePassword,
  listBadges,
  updateNickname,
  type Badge,
  type UpdatedProfile,
} from "./services/account-service"
import { serverErrorMessage } from "./models/errors"

export function AccountPage() {
  const [profile, setProfile] = useState<Profile | null>(null)
  const [profileError, setProfileError] = useState<string | null>(null)
  const [badges, setBadges] = useState<Badge[]>([])
  const [badgesError, setBadgesError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    Promise.allSettled([profileService(), listBadges()]).then(
      ([profileResult, badgesResult]) => {
        if (profileResult.status === "fulfilled") setProfile(profileResult.value)
        else setProfileError("Could not load your profile.")
        if (badgesResult.status === "fulfilled") setBadges(badgesResult.value)
        else setBadgesError("Could not load your badges.")
        setLoading(false)
      }
    )
  }, [])

  return (
    <div className="app-page">
      <AppHeader />
      <main className="budget-page">
        <p className="auth-eyebrow">Account</p>
        <h1 className="budget-title">Your profile and achievements.</h1>
        <p className="budget-lead">
          {profile ? profile.email : "Manage your identity and review your unlocked badges."}
        </p>

        {loading && <p className="budget-meta" role="status">Loading…</p>}

        {!loading && (
          <div className="budget-layout">
            <div style={{ display: "grid", gap: 24 }}>
              {profileError && <p className="auth-form-error" role="alert">{profileError}</p>}
              {profile && (
                <NicknameForm
                  initial={profile.nickname}
                  onUpdated={(updated) =>
                    setProfile((prev) => (prev ? { ...prev, ...updated } : prev))
                  }
                />
              )}
              {profile && <PasswordForm />}
              {profile?.role === "admin" && (
                <Link to="/admin" className="button-admin">
                  Panel admin
                </Link>
              )}
            </div>

            <section aria-labelledby="badges-title">
              <div className="learn-card">
                <h2 id="badges-title" className="budget-card-title">Badges</h2>
                {badgesError && <p className="auth-form-error" role="alert">{badgesError}</p>}
                {!badgesError && badges.length === 0 && (
                  <p className="budget-meta">No badges have been published yet.</p>
                )}
                {badges.length > 0 && (
                  <ul className="learn-grid" style={{ marginTop: 8 }}>
                    {badges.map((badge) => (
                      <BadgeCard key={badge.id} badge={badge} />
                    ))}
                  </ul>
                )}
              </div>
            </section>
          </div>
        )}
      </main>
    </div>
  )
}

function NicknameForm({
  initial,
  onUpdated,
}: {
  initial: string
  onUpdated: (profile: UpdatedProfile) => void
}) {
  const [nickname, setNickname] = useState(initial)
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null)
  const [saving, setSaving] = useState(false)

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setSaving(true)
    setStatus(null)
    try {
      const updated = await updateNickname(nickname.trim())
      onUpdated({ id: updated.id, email: updated.email, nickname: updated.nickname })
      setNickname(updated.nickname)
      setStatus({ ok: true, text: "Display name updated." })
    } catch (err) {
      setStatus({
        ok: false,
        text: serverErrorMessage(err, "Could not update your display name."),
      })
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="learn-card" aria-labelledby="nickname-title">
      <h2 id="nickname-title" className="budget-card-title">Display name</h2>
      <form className="budget-form" onSubmit={handleSubmit}>
        <div className="budget-field">
          <label htmlFor="nickname-input">Visible name</label>
          <input
            id="nickname-input"
            type="text"
            required
            minLength={2}
            value={nickname}
            onChange={(e) => setNickname(e.target.value)}
          />
        </div>
        {status && (
          <p className={status.ok ? "budget-status" : "auth-form-error"} role="status">
            {status.text}
          </p>
        )}
        <button type="submit" className="budget-primary" disabled={saving}>
          {saving ? "Saving…" : "Save name"}
        </button>
      </form>
    </section>
  )
}

function PasswordForm() {
  const [currentPassword, setCurrentPassword] = useState("")
  const [newPassword, setNewPassword] = useState("")
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null)
  const [saving, setSaving] = useState(false)

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setSaving(true)
    setStatus(null)
    try {
      await changePassword(currentPassword, newPassword)
      setCurrentPassword("")
      setNewPassword("")
      setStatus({ ok: true, text: "Password updated." })
    } catch (err) {
      setStatus({
        ok: false,
        text: serverErrorMessage(err, "Could not update your password."),
      })
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="learn-card" aria-labelledby="password-title">
      <h2 id="password-title" className="budget-card-title">Change password</h2>
      <form className="budget-form" onSubmit={handleSubmit}>
        <div className="budget-field">
          <label htmlFor="current-password-input">Current password</label>
          <input
            id="current-password-input"
            type="password"
            required
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
          />
        </div>
        <div className="budget-field">
          <label htmlFor="new-password-input">New password (at least 8 characters)</label>
          <input
            id="new-password-input"
            type="password"
            required
            minLength={8}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
          />
        </div>
        {status && (
          <p className={status.ok ? "budget-status" : "auth-form-error"} role="status">
            {status.text}
          </p>
        )}
        <button type="submit" className="budget-primary" disabled={saving}>
          {saving ? "Updating…" : "Update password"}
        </button>
      </form>
    </section>
  )
}

function BadgeCard({ badge }: { badge: Badge }) {
  const unlocked = badge.unlocked
  return (
    <li
      className="learn-card"
      style={unlocked ? undefined : { opacity: 0.55 }}
      aria-label={`${badge.name}: ${unlocked ? "unlocked" : "locked"}`}
    >
      <h3 className="learn-module-title">{badge.name}</h3>
      <p className="budget-meta" style={{ marginBottom: 0 }}>
        {unlocked && badge.unlocked_at
          ? `✓ Unlocked · ${new Date(badge.unlocked_at).toLocaleDateString(undefined, {
              year: "numeric",
              month: "short",
              day: "numeric",
            })}`
          : "Locked"}
      </p>
    </li>
  )
}
