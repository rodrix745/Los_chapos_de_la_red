import type { ReactNode } from "react"
import { Link } from "@tanstack/react-router"
import { finlearnLogo } from "../../assets"

type AuthLayoutProps = {
  mode: "login" | "register"
  children: ReactNode
}

export function AuthLayout({ mode, children }: AuthLayoutProps) {
  const registering = mode === "register"

  return (
    <div className="auth-page">
      <a className="skip-link" href="#auth-form">Skip to form</a>
      <header className="auth-header">
        <div className="auth-header-inner">
          <Link to="/login" className="auth-brand" aria-label="FinLearn home">
            <img src={finlearnLogo} alt="FinLearn" width="190" height="63" />
          </Link>
          <Link className="auth-header-link" to={registering ? "/login" : "/register"}>
            {registering ? "Already have an account?" : "Create an account"}
            <span aria-hidden="true"> ↗</span>
          </Link>
        </div>
      </header>

      <main className="auth-content">
        <aside className="auth-welcome" aria-label="About FinLearn">
          <div className="auth-welcome-copy">
            <p className="auth-eyebrow">Learn. Practice. Move forward.</p>
            <h2>Your money. <br />Your next adventure.</h2>
            <p>Make sense of your finances with bite-sized lessons and a budget for everyday life.</p>
          </div>
          <div className="auth-illustration" aria-hidden="true">
            <div className={`finlearn-mascot mascot-outlined ${registering ? "mascot-flight" : "mascot-standing"}`} />
          </div>
          <ol className="auth-benefits">
            <li><span>01</span> Learn at your own pace</li>
            <li><span>02</span> Practice with real-life examples</li>
            <li><span>03</span> Keep track of your progress</li>
          </ol>
        </aside>

        <section className="auth-panel" aria-labelledby="auth-title">
          {children}
        </section>
      </main>
      <footer className="auth-footer">Learn with confidence. Plan with purpose.</footer>
      <svg className="mascot-filter" aria-hidden="true" width="0" height="0">
        <defs>
          <filter id="mascot-outline" x="-20%" y="-20%" width="140%" height="140%" colorInterpolationFilters="sRGB">
            <feMorphology in="SourceAlpha" operator="dilate" radius="3" result="edge" />
            <feFlood floodColor="white" result="white" />
            <feComposite in="white" in2="edge" operator="in" result="outline" />
            <feMerge><feMergeNode in="outline" /><feMergeNode in="SourceGraphic" /></feMerge>
          </filter>
        </defs>
      </svg>
    </div>
  )
}
