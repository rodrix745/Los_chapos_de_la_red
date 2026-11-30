import { useState, type FormEvent } from "react"
import { useNavigate, Link } from "@tanstack/react-router"
import { loginService } from "./services/login-service"
import { isApiError } from "../../api"
import { setToken } from "../../auth"
import { AuthLayout } from "../../components/auth/AuthLayout"
import { AuthField } from "../../components/auth/AuthField"

export function LoginPage() {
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
      const { token } = await loginService({
        email: String(formData.get("email") ?? ""),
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
    <AuthLayout mode="login">
      <p className="auth-eyebrow">Your next step starts here</p>
      <h1 id="auth-title">Good to see you.</h1>
      <p className="auth-description">Pick up your learning right where you left off.</p>
      <form id="auth-form" onSubmit={handleSubmit} className="auth-form" noValidate aria-busy={submitting}>
        <AuthField name="email" label="Email address" type="email" autoComplete="email" placeholder="you@example.com" required error={fieldErrors.email} />
        <AuthField name="password" label="Password" type="password" autoComplete="current-password" placeholder="Enter your password" required error={fieldErrors.password} />
        {formError && <p className="auth-form-error" role="alert">{formError}</p>}
        <button type="submit" disabled={submitting} className="auth-submit">
          {submitting ? "Logging in…" : "Log in"}
          <span aria-hidden="true">{submitting ? "" : "→"}</span>
        </button>
      </form>
      <p className="auth-switch">New here? <Link to="/register">Create an account</Link></p>
      <p className="auth-privacy">Your account keeps your learning and plans in one place.</p>
    </AuthLayout>
  )
}
