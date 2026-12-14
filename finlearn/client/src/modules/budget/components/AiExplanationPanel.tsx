import { useEffect, useState } from "react"
import { isApiError } from "../../../api"
import {
  getAiExplanation,
  requestAiExplanation,
  type AiExplanation,
} from "../services/budget-service"

type AiExplanationPanelProps = { budgetId: number }

// HU 5.2 / BR-37..BR-40: explicit consent, aggregated data only, clear AI label,
// and a rule-based explanation when the AI provider is unavailable.
export function AiExplanationPanel({ budgetId }: AiExplanationPanelProps) {
  const [explanation, setExplanation] = useState<AiExplanation | null>(null)
  const [consent, setConsent] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Show the last persisted explanation without calling the AI again.
  useEffect(() => {
    const controller = new AbortController()
    getAiExplanation(budgetId, controller.signal)
      .then(setExplanation)
      .catch(() => {
        // 404 means no explanation yet; any other failure leaves the request button available.
      })
    return () => controller.abort()
  }, [budgetId])

  async function handleExplain() {
    if (!consent) return
    setLoading(true)
    setError(null)
    try {
      setExplanation(await requestAiExplanation(budgetId))
    } catch (err) {
      setError(
        isApiError(err) && err.data.message
          ? err.data.message
          : "We could not get an explanation right now. Your plan is still saved; try again in a moment.",
      )
    } finally {
      setLoading(false)
    }
  }

  const fromAi = explanation?.source === "EXTERNAL_AI"

  return (
    <section className="budget-card budget-ai" aria-labelledby="ai-title" aria-busy={loading}>
      <h2 id="ai-title" className="budget-card-title">Understand your plan</h2>
      <p className="budget-meta">
        Get clear, personalized advice about how you distribute your money.
      </p>

      <label className="budget-consent">
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
        <span>
          I authorize FinLearn to send my plan's totals (income, percentages and amounts per category) to an external
          AI service. My name, email and expense names are never shared.
        </span>
      </label>

      <button type="button" className="budget-primary" onClick={handleExplain} disabled={!consent || loading}>
        {loading ? "Asking the AI…" : explanation ? "Explain my plan again" : "Explain my plan"}
      </button>
      {loading && <p className="budget-meta" role="status">This can take up to 10 seconds.</p>}
      {error && <p className="auth-form-error" role="alert">{error}</p>}

      {explanation && (
        <article className={`budget-explanation ${fromAi ? "is-ai" : "is-fallback"}`} aria-live="polite">
          <span className="budget-badge">{fromAi ? "AI-generated" : "Basic explanation"}</span>
          {!fromAi && (
            <p className="budget-meta">
              The AI service is not available right now, so this explanation was built from FinLearn's budgeting rules.
              Your plan's calculation is unchanged.
            </p>
          )}
          <p className="budget-explanation-summary">{explanation.summary}</p>
          <ul>
            {explanation.recommendations.map((recommendation) => (
              <li key={recommendation}>{recommendation}</li>
            ))}
          </ul>
          <p className="budget-disclaimer">
            Generated {new Date(explanation.generated_at).toLocaleString()}.{" "}
            {fromAi && "AI can make mistakes; use this as guidance, not financial advice."}
          </p>
        </article>
      )}
    </section>
  )
}
