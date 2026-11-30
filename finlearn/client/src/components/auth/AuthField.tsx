import { useState, type InputHTMLAttributes } from "react"

type AuthFieldProps = InputHTMLAttributes<HTMLInputElement> & {
  name: string
  label: string
  error?: string
  hint?: string
}

export function AuthField({ name, label, error, hint, type = "text", ...props }: AuthFieldProps) {
  const [revealed, setRevealed] = useState(false)
  const password = type === "password"
  const description = [hint ? `${name}-hint` : "", error ? `${name}-error` : ""].filter(Boolean).join(" ")

  return (
    <div className="auth-field">
      <label htmlFor={name}>{label}</label>
      <div className={`auth-input-wrap ${error ? "has-error" : ""}`}>
        <input
          {...props}
          id={name}
          name={name}
          type={password && revealed ? "text" : type}
          aria-invalid={error ? true : undefined}
          aria-describedby={description || undefined}
        />
        {password && (
          <button className="password-toggle" type="button" onClick={() => setRevealed(!revealed)} aria-label={revealed ? "Hide password" : "Show password"} aria-pressed={revealed}>
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
              <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
              <circle cx="12" cy="12" r="3" />
              {revealed && <path d="m3 3 18 18" />}
            </svg>
          </button>
        )}
      </div>
      {hint && <p className="auth-hint" id={`${name}-hint`}>{hint}</p>}
      {error && <p className="auth-field-error" id={`${name}-error`} role="alert">{error}</p>}
    </div>
  )
}
