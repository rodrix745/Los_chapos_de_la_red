import { useState } from "react"
import { Link, useNavigate } from "@tanstack/react-router"
import { finlearnLogo } from "../assets"
import { clearToken } from "../auth"

export function AppHeader() {
  const navigate = useNavigate()
  const [menuOpen, setMenuOpen] = useState(false)

  function handleLogout() {
    clearToken()
    setMenuOpen(false)
    void navigate({ to: "/login" })
  }

  return (
    <header className="auth-header">
      <div className="auth-header-inner">
        <Link to="/" className="auth-brand" aria-label="FinLearn home">
          <img src={finlearnLogo} alt="FinLearn" width="190" height="63" />
        </Link>
        <nav className="app-nav" aria-label="Main">
          <Link to="/" activeOptions={{ exact: true }} activeProps={{ className: "is-active" }}>Home</Link>
          <Link to="/learn" activeProps={{ className: "is-active" }}>Learn</Link>
          <Link to="/budget" activeProps={{ className: "is-active" }}>My budget</Link>
          <Link to="/simulator" activeProps={{ className: "is-active" }}>Simulation</Link>
        </nav>
        <div className="app-header-actions">
          <div className="app-avatar-wrap">
            <button
              type="button"
              className="app-avatar"
              aria-label="Your account menu"
              title="Your account"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((open) => !open)}
            >
              <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
                <circle cx="12" cy="8" r="4.2" fill="#4cae4f" />
                <path
                  d="M4.2 20.4c0-4.3 3.5-6.8 7.8-6.8s7.8 2.5 7.8 6.8Z"
                  fill="#4cae4f"
                />
              </svg>
            </button>
            {menuOpen && (
              <>
                <button
                  type="button"
                  className="app-backdrop"
                  aria-label="Close account menu"
                  onClick={() => setMenuOpen(false)}
                />
                <div className="app-menu" role="menu">
                  <Link to="/account" role="menuitem" onClick={() => setMenuOpen(false)}>
                    Your profile
                  </Link>
                  <button type="button" role="menuitem" onClick={handleLogout}>
                    Log out
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </header>
  )
}
