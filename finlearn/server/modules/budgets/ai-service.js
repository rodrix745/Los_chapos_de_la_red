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

export async function generateBudgetAiExplanation(budgetRow, ruleRow) {
  const anonymizedPayload = buildAnonymizedBudgetPayload(budgetRow, ruleRow)
  const aiUrl = process.env.AI_EXPLANATION_URL?.trim()

  if (!aiUrl) {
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

  try {
    // Create a fresh per-request timeout signal so each request gets its own timer.
    const response = await fetch(aiUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify(anonymizedPayload),
      signal: AbortSignal.timeout(timeoutMs),
    })

    if (!response.ok) {
      return buildDeterministicFallbackExplanation(anonymizedPayload)
    }

    const rawJson = await response.json()
    const parsed = externalAiResponseSchema.safeParse(rawJson)
    if (!parsed.success) {
      return buildDeterministicFallbackExplanation(anonymizedPayload)
    }

    return {
      source: 'EXTERNAL_AI',
      fallbackUsed: false,
      summary: parsed.data.summary,
      recommendations: parsed.data.recommendations,
    }
  } catch {
    return buildDeterministicFallbackExplanation(anonymizedPayload)
  }
}
