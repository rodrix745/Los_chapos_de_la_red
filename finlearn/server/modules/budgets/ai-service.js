import { z } from 'zod'

const DEFAULT_AI_TIMEOUT_MS = 10000

const externalAiResponseSchema = z.object({
  summary: z.string().trim().min(1),
  recommendations: z.array(z.string().trim().min(1)).min(1),
})

// BR-37: Build an anonymized, aggregate-only payload with zero PII or free-text expense labels.
export function buildAnonymizedBudgetPayload(budgetRow, ruleRow) {
  const alerts = Array.isArray(budgetRow.deficitAlertsJson) ? budgetRow.deficitAlertsJson : []
  const breakdown = Array.isArray(budgetRow.breakdownJson) ? budgetRow.breakdownJson : []

  return {
    currency: 'COP',
    month: budgetRow.month,
    monthly_income_cop: budgetRow.monthlyIncomeCop,
    rule: {
      name: ruleRow.name,
      needs_pct: ruleRow.needsPct,
      wants_pct: ruleRow.wantsPct,
      savings_pct: ruleRow.savingsPct,
    },
    savings_goal_cop: budgetRow.savingsGoalCop ?? null,
    total_fixed_expenses_cop: budgetRow.totalFixedExpensesCop,
    has_deficit: budgetRow.hasDeficit,
    deficit_alerts: alerts.map((alert) => ({
      bucket: alert.bucket,
      allocated_cop: alert.allocated_cop,
      spent_cop: alert.spent_cop,
      difference_cop: alert.difference_cop,
    })),
    breakdown: breakdown.map((item) => ({
      bucket: item.bucket,
      percentage: item.percentage,
      allocated_cop: item.allocated_cop,
      remaining_cop: item.remaining_cop,
    })),
  }
}

// BR-40: Deterministic local fallback explanation when external AI is unavailable or times out.
export function buildDeterministicFallbackExplanation(anonymizedPayload) {
  const {
    month,
    monthly_income_cop: income,
    total_fixed_expenses_cop: fixedExpenses,
    savings_goal_cop: savingsGoal,
    has_deficit: hasDeficit,
    deficit_alerts: alerts,
    breakdown,
    rule,
  } = anonymizedPayload

  const formatCop = (val) => `${Math.round(val).toLocaleString('es-CO')} COP`
  const savingsBucket = breakdown.find((b) => b.bucket === 'SAVINGS')
  const recommendations = []

  let summary
  if (hasDeficit) {
    const affectedBuckets = alerts.map((a) => a.bucket).join(', ')
    summary =
      `Tu presupuesto de ${month} bajo la regla ${rule.name} (${rule.needs_pct}/${rule.wants_pct}/${rule.savings_pct}) ` +
      `presenta déficit en: ${affectedBuckets || 'el balance general'}. ` +
      `Tus gastos fijos suman ${formatCop(fixedExpenses)} frente a un ingreso de ${formatCop(income)}.`

    for (const alert of alerts) {
      recommendations.push(
        `Reduce compromisos en ${alert.bucket} en al menos ${formatCop(alert.difference_cop)} para ajustarte al tope de ${formatCop(alert.allocated_cop)}.`,
      )
    }
  } else {
    summary =
      `Tu presupuesto de ${month} bajo la regla ${rule.name} (${rule.needs_pct}/${rule.wants_pct}/${rule.savings_pct}) ` +
      `está equilibrado: comprometes ${formatCop(fixedExpenses)} de ${formatCop(income)} sin exceder ningún rubro.`
  }

  if (savingsBucket) {
    if (savingsGoal !== null && savingsGoal > savingsBucket.allocated_cop) {
      recommendations.push(
        `Tu meta de ahorro (${formatCop(savingsGoal)}) supera el cupo sugerido (${formatCop(savingsBucket.allocated_cop)}); ajústala o libera margen en deseos.`,
      )
    } else {
      recommendations.push(
        `Automatiza la transferencia de ${formatCop(savingsBucket.allocated_cop)} (${rule.savings_pct}%) a tu rubro de ahorro al recibir tu ingreso.`,
      )
    }
  }

  if (recommendations.length === 0) {
    recommendations.push(
      'Registra tus gastos variables semanalmente para mantener cada rubro dentro de su porcentaje asignado.',
    )
  }

  return {
    source: 'LOCAL_FALLBACK',
    fallbackUsed: true,
    summary,
    recommendations,
  }
}

const SYSTEM_PROMPT =
  'Eres un asesor de finanzas personales de FinLearn, una plataforma educativa colombiana. ' +
  'Recibes un presupuesto mensual anónimo en JSON (montos en pesos colombianos, COP). ' +
  'Explica en español claro y cercano cómo está distribuido el ingreso según la regla aplicada, ' +
  'señala los rubros en déficit si los hay y da consejos concretos y accionables. ' +
  'Los rubros son NEEDS (necesidades), WANTS (deseos) y SAVINGS (ahorro). ' +
  'No inventes datos que no estén en el JSON. ' +
  'Responde únicamente con un objeto JSON con esta forma exacta: ' +
  '{"summary": "<2 a 4 frases>", "recommendations": ["<consejo>", "..."]} ' +
  'con entre 2 y 4 recomendaciones.'

// OpenAI-compatible Chat Completions request (OpenAI, Gemini, Groq, OpenRouter, Ollama...).
// Only the anonymized payload is sent (BR-38).
function buildChatCompletionsBody(model, anonymizedPayload) {
  return {
    model,
    response_format: { type: 'json_object' },
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: JSON.stringify(anonymizedPayload) },
    ],
  }
}

// Models sometimes wrap JSON in a ```json fence even when asked not to.
function parseChatCompletionsContent(rawJson) {
  const content = rawJson?.choices?.[0]?.message?.content
  if (typeof content !== 'string') return null
  const unfenced = content.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')
  try {
    return JSON.parse(unfenced)
  } catch {
    return null
  }
}

// Logs why the external AI was not used, so misconfiguration (wrong key, model or URL)
// or timeouts are visible in the server logs. Never logs the API key or the payload.
function logFallback(reason) {
  console.warn(`[ai-explanation] using local fallback: ${reason}`)
}

export async function generateBudgetAiExplanation(budgetRow, ruleRow) {
  const anonymizedPayload = buildAnonymizedBudgetPayload(budgetRow, ruleRow)
  const aiUrl = process.env.AI_EXPLANATION_URL?.trim()
  // When a model is configured, AI_EXPLANATION_URL is an OpenAI-compatible
  // /chat/completions endpoint; otherwise it receives the raw payload directly.
  const model = process.env.AI_EXPLANATION_MODEL?.trim()

  if (!aiUrl) {
    logFallback('AI_EXPLANATION_URL is not set')
    return buildDeterministicFallbackExplanation(anonymizedPayload)
  }

  const configuredTimeout = Number(process.env.AI_EXPLANATION_TIMEOUT_MS)
  const timeoutMs =
    Number.isFinite(configuredTimeout) && configuredTimeout > 0
      ? configuredTimeout
      : DEFAULT_AI_TIMEOUT_MS

  const headers = { 'Content-Type': 'application/json' }
  if (process.env.AI_EXPLANATION_API_KEY) {
    headers.Authorization = `Bearer ${process.env.AI_EXPLANATION_API_KEY}`
  }

  const requestBody = model
    ? buildChatCompletionsBody(model, anonymizedPayload)
    : anonymizedPayload

  try {
    // Create a fresh per-request timeout signal so each request gets its own timer.
    const response = await fetch(aiUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify(requestBody),
      signal: AbortSignal.timeout(timeoutMs),
    })

    if (!response.ok) {
      const detail = (await response.text().catch(() => '')).slice(0, 300)
      logFallback(`provider responded HTTP ${response.status} ${detail}`)
      return buildDeterministicFallbackExplanation(anonymizedPayload)
    }

    const rawJson = await response.json()
    const parsed = externalAiResponseSchema.safeParse(
      model ? parseChatCompletionsContent(rawJson) : rawJson,
    )
    if (!parsed.success) {
      logFallback('provider response does not match { summary, recommendations }')
      return buildDeterministicFallbackExplanation(anonymizedPayload)
    }

    return {
      source: 'EXTERNAL_AI',
      fallbackUsed: false,
      summary: parsed.data.summary,
      recommendations: parsed.data.recommendations,
    }
  } catch (error) {
    logFallback(
      error?.name === 'TimeoutError'
        ? `no response within ${timeoutMs} ms (AI_EXPLANATION_TIMEOUT_MS)`
        : `request failed: ${error?.message ?? error}`,
    )
    return buildDeterministicFallbackExplanation(anonymizedPayload)
  }
}
