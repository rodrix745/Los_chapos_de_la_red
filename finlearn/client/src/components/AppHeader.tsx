import { Link, useNavigate } from "@tanstack/react-router"
import { finlearnLogo } from "../assets"
import { clearToken } from "../auth"

export function AppHeader() {
  const navigate = useNavigate()

  function handleLogout() {
    clearToken()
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
        <button type="button" className="auth-header-link app-logout" onClick={handleLogout}>Log out</button>
      </div>
    </header>
  )
}
