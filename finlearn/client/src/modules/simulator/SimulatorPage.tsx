import { useEffect, useState } from "react"
import { AppHeader } from "../../components/AppHeader"
import { ProgressBar } from "../learn/components/ProgressBar"
import { formatCop } from "../budget/models/format"
import {
  getActiveSimulation,
  getSimulation,
  getSimulationSummary,
  listScenarios,
  startSimulation,
  submitDecision,
  type DecisionOption,
  type SimulationScenario,
  type SimulationState,
  type SimulationSummary,
} from "./services/simulation-service"
import { simulationErrorMessage } from "./models/errors"

const RATING_LABELS: Record<string, string> = {
  EXCELLENT: "Excellent",
  GOOD: "Good",
  FAIR: "Fair",
  CRITICAL: "Critical",
}

export function SimulatorPage() {
  const [scenarios, setScenarios] = useState<SimulationScenario[]>([])
  const [scenarioId, setScenarioId] = useState<number | null>(null)
  const [state, setState] = useState<SimulationState | null>(null)
  const [summary, setSummary] = useState<SimulationSummary | null>(null)
  const [consequence, setConsequence] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [working, setWorking] = useState(true)

  async function load(scenario: number) {
    setWorking(true)
    setError(null)
    setConsequence(null)
    setSummary(null)
    setScenarioId(scenario)
    try {
      setState(await startSimulation(scenario))
    } catch (e) {
      setState(null)
      setError(simulationErrorMessage(e, "We could not start the simulation."))
    } finally {
      setWorking(false)
    }
  }

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller

    Promise.all([listScenarios(signal), getActiveSimulation(signal)])
      .then(async ([rows, active]) => {
        if (signal.aborted) return
        if (rows.length === 0 && active.id === null) {
          setError("There are no published scenarios yet. Check back soon.")
          return
        }

        setScenarios(rows)
        const current = active.id === null
          ? await startSimulation(rows[0].id, signal)
          : await getSimulation(active.id, signal)
        if (signal.aborted) return

        setScenarioId(current.scenario_id)
        setState(current)
      })
      .catch((error) => {
        if (!signal.aborted) setError(simulationErrorMessage(error, "We could not load the simulation."))
      })
      .finally(() => {
        if (!signal.aborted) setWorking(false)
      })
    return () => controller.abort()
  }, [])

  async function handleDecision(option: DecisionOption) {
    if (!state || working) return
    setWorking(true)
    setError(null)
    try {
      const result = await submitDecision(state.simulation_id, state.current_day, option.id)
      setState(result.updated_state)
      setConsequence(result.decision_applied.consequence_text)
      if (result.updated_state.status === "COMPLETED") {
        setSummary(await getSimulationSummary(result.updated_state.simulation_id))
      }
    } catch (e) {
      setError(simulationErrorMessage(e, "We could not register your decision."))
    } finally {
      setWorking(false)
    }
  }

  const scenario = scenarios.find((s) => s.id === scenarioId)

  return (
    <div className="app-page">
      <AppHeader />
      <main className="budget-page">
        <p className="auth-eyebrow">Simulation</p>
        <h1 className="budget-title">{scenario?.title ?? "One month, three setbacks."}</h1>
        <p className="budget-lead">
          {scenario?.description ??
            "Decide where the money comes from and watch your month change. Amounts in Colombian pesos."}
        </p>

        {scenarios.length > 1 && scenarioId !== null && (
          <div className="budget-field" style={{ maxWidth: 360, marginBottom: 24 }}>
            <label htmlFor="scenario-select">Scenario</label>
            <select
              id="scenario-select"
              value={scenarioId}
              disabled={working}
              onChange={(e) => void load(Number(e.target.value))}
            >
              {scenarios.map((s) => (
                <option key={s.id} value={s.id}>{s.title}</option>
              ))}
            </select>
          </div>
        )}

        {error && (
          <div className="learn-card" style={{ marginBottom: 24 }}>
            <p className="auth-form-error" role="alert">{error}</p>
            {scenarioId !== null && (
              <p className="budget-actions">
                <button type="button" className="budget-secondary" onClick={() => void load(scenarioId)}>
                  Try again
                </button>
              </p>
            )}
          </div>
        )}

        {state && <MetricsRow state={state} />}

        {state && !summary && (
          <section className="learn-card learn-continue" aria-labelledby="day-prompt-title">
            <p className="auth-eyebrow" style={{ margin: 0 }}>
              Day {state.current_day} of {state.total_days}
            </p>
            <h2 id="day-prompt-title" className="learn-continue-title">{state.day_prompt}</h2>
            <div className="budget-actions">
              {state.available_decisions.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  className="budget-secondary"
                  disabled={working}
                  onClick={() => void handleDecision(option)}
                >
                  {option.label} →
                </button>
              ))}
            </div>
            {consequence && <p className="budget-status">{consequence}</p>}
          </section>
        )}

        {state && summary && (
          <section className="learn-card" aria-labelledby="summary-title">
            <p className="auth-eyebrow" style={{ margin: 0 }}>30-day summary</p>
            <h2 id="summary-title" className="learn-continue-title">
              Financial score: {summary.final_score} / 100
            </h2>
            <p className="budget-meta">
              Financial health: {RATING_LABELS[summary.financial_health_rating] ?? summary.financial_health_rating}
            </p>
            <ul className="budget-status" style={{ listStyle: "disc", paddingLeft: 20 }}>
              {summary.recommendations.map((rec, i) => (
                <li key={i}>{rec}</li>
              ))}
            </ul>
            <p className="budget-actions">
              <button
                type="button"
                className="budget-primary"
                disabled={working}
                onClick={() => scenarioId !== null && void load(scenarioId)}
              >
                Play the month again →
              </button>
            </p>
          </section>
        )}

        <p className="budget-disclaimer">
          Educational simulation. The amounts do not represent real money movements.
        </p>
      </main>
    </div>
  )
}

function MetricsRow({ state }: { state: SimulationState }) {
  return (
    <>
      <ProgressBar
        value={state.current_day}
        max={state.total_days}
        label="Days elapsed in the month"
      />
      <ul className="learn-grid" style={{ marginTop: 16, marginBottom: 24 }}>
        <li className="learn-card">
          <p className="auth-eyebrow" style={{ margin: 0 }}>Day</p>
          <h2 className="learn-module-title">{state.current_day} of {state.total_days}</h2>
        </li>
        <li className="learn-card">
          <p className="auth-eyebrow" style={{ margin: 0 }}>Balance</p>
          <h2 className="learn-module-title">{formatCop(state.balance_cop)}</h2>
        </li>
        <li className="learn-card">
          <p className="auth-eyebrow" style={{ margin: 0 }}>Savings</p>
          <h2 className="learn-module-title">{formatCop(state.savings_cop)}</h2>
        </li>
        <li className="learn-card">
          <p className="auth-eyebrow" style={{ margin: 0 }}>Debt</p>
          <h2 className="learn-module-title">{formatCop(state.debt_cop)}</h2>
        </li>
        <li className="learn-card">
          <p className="auth-eyebrow" style={{ margin: 0 }}>Wellbeing</p>
          <ProgressBar
            value={state.wellbeing_score}
            max={100}
            label="Wellbeing score"
          />
        </li>
      </ul>
    </>
  )
}
