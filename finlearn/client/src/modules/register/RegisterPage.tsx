import { useState, type FormEvent } from "react"
import { useNavigate, Link } from "@tanstack/react-router"
import { registerService } from "./services/register-service"
import { isApiError } from "../../api"
import { setToken } from "../../auth"
import { AuthLayout } from "../../components/auth/AuthLayout"
import { AuthField } from "../../components/auth/AuthField"

export function RegisterPage() {
  const navigate = useNavigate()
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const formData = new FormData(event.currentTarget)
    setFieldErrors({})
    setFormError(null)
    setSubmitting(true)
    try {
      const { token } = await registerService({
        email: String(formData.get("email") ?? ""),
        nickname: String(formData.get("nickname") ?? ""),
        password: String(formData.get("password") ?? ""),
      })
      setToken(token)
      await navigate({ to: "/" })
    } catch (error) {
      if (isApiError(error) && error.status === 400) {
        setFieldErrors(error.data.errors ?? {})
      } else if (isApiError(error)) {
        setFormError(error.data.message ?? "Something went wrong")
      } else {
        setFormError("Something went wrong")
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthLayout mode="register">
      <p className="auth-eyebrow">A little learning. A lasting change.</p>
      <h1 id="auth-title">Create your account.</h1>
      <p className="auth-description">One profile for your lessons and your plans.</p>
      <form id="auth-form" onSubmit={handleSubmit} className="auth-form" noValidate aria-busy={submitting}>
        <AuthField name="nickname" label="Nickname" autoComplete="nickname" placeholder="What should we call you?" required error={fieldErrors.nickname} />
        <AuthField name="email" label="Email address" type="email" autoComplete="email" placeholder="you@example.com" required error={fieldErrors.email} />
        <AuthField name="password" label="Password" type="password" autoComplete="new-password" placeholder="Create a password" minLength={8} required hint="Use at least 8 characters." error={fieldErrors.password} />
        {formError && <p className="auth-form-error" role="alert">{formError}</p>}
        <button type="submit" disabled={submitting} className="auth-submit">
          {submitting ? "Creating your account…" : "Create my account"}
          <span aria-hidden="true">{submitting ? "" : "→"}</span>
        </button>
      </form>
      <p className="auth-switch">Already have an account? <Link to="/login">Log in</Link></p>
      <p className="auth-privacy">Your account keeps your learning and plans in one place.</p>
    </AuthLayout>
  )
}
