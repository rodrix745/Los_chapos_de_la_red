import { Link } from "@tanstack/react-router"

export function LoadError({ message }: { message: string }) {
  return (
    <div className="learn-card">
      <p className="auth-form-error" role="alert">{message}</p>
      <p className="budget-actions">
        <Link to="/learn" className="budget-secondary">Back to the learning paths</Link>
      </p>
    </div>
  )
}
