export const TOTAL_SIMULATION_DAYS = 30

export function roundCop(value) {
  return Math.round(value * 100) / 100
}

export function clampWellbeing(value) {
  return Math.max(0, Math.min(100, Math.round(value)))
}

const DEFAULT_DAY_TEMPLATES = [
  {
    prompt: 'Inicio de semana: decides cómo organizar tus almuerzos y transporte.',
    options: [
      {
        label: 'Preparar almuerzo en casa y usar transporte público',
        balance_delta_cop: -18000,
        savings_delta_cop: 15000,
        debt_delta_cop: 0,
        wellbeing_delta: 2,
        consequence_text: 'Ahorraste dinero en comida fuera y fortaleciste tu fondo.',
      },
      {
        label: 'Pedir domicilio y usar plataformas de transporte',
        balance_delta_cop: -65000,
        savings_delta_cop: 0,
        debt_delta_cop: 0,
        wellbeing_delta: 3,
        consequence_text: 'Ganaste comodidad hoy, pero tu flujo de caja diario bajó.',
      },
    ],
  },
  {
    prompt: 'Surge una promoción relámpago de entretenimiento y compras en línea.',
    options: [
      {
        label: 'Aplicar la regla de esperar 24 horas y no comprar por impulso',
        balance_delta_cop: 0,
        savings_delta_cop: 25000,
        debt_delta_cop: 0,
        wellbeing_delta: 1,
        consequence_text: 'Evitaste un gasto innecesario y destinaste ese monto al ahorro.',
      },
      {
        label: 'Comprar a cuotas con tarjeta de crédito',
        balance_delta_cop: 0,
        savings_delta_cop: 0,
        debt_delta_cop: 180000,
        wellbeing_delta: 2,
        consequence_text: 'Adquiriste el artículo, pero aumentaste tu deuda con intereses.',
      },
    ],
  },
  {
    prompt: 'Recibes un ingreso extra por una tutoría o trabajo independiente.',
    options: [
      {
        label: 'Transferir 70% al ahorro y dejar 30% en saldo disponible',
        balance_delta_cop: 30000,
        savings_delta_cop: 70000,
        debt_delta_cop: 0,
        wellbeing_delta: 3,
        consequence_text: 'Equilibraste liquidez inmediata con crecimiento de ahorro.',
      },
      {
        label: 'Gastar todo el ingreso extra en salidas del fin de semana',
        balance_delta_cop: 0,
        savings_delta_cop: 0,
        debt_delta_cop: 0,
        wellbeing_delta: 4,
        consequence_text: 'Disfrutaste el fin de semana, aunque sin impacto en tu patrimonio.',
      },
    ],
  },
  {
    prompt: 'Se presenta un imprevisto menor de salud o reparación en casa.',
    options: [
      {
        label: 'Cubrirlo con tu saldo disponible sin endeudarte',
        balance_delta_cop: -90000,
        savings_delta_cop: 0,
        debt_delta_cop: 0,
        wellbeing_delta: 1,
        consequence_text: 'Resolviste el imprevisto a tiempo sin generar intereses.',
      },
      {
        label: 'Diferirlo con crédito rápido de alto costo',
        balance_delta_cop: 0,
        savings_delta_cop: 0,
        debt_delta_cop: 110000,
        wellbeing_delta: -2,
        consequence_text: 'Conservaste efectivo hoy, pero asumiste una deuda costosa.',
      },
    ],
  },
  {
    prompt: 'Revisión periódica de suscripciones digitales y servicios del hogar.',
    options: [
      {
        label: 'Cancelar suscripciones que no usas y optimizar consumo',
        balance_delta_cop: 20000,
        savings_delta_cop: 20000,
        debt_delta_cop: 0,
        wellbeing_delta: 2,
        consequence_text: 'Redujiste gastos hormiga recurrentes de forma sostenible.',
      },
      {
        label: 'Mantener todos los planes activos sin cambios',
        balance_delta_cop: -25000,
        savings_delta_cop: 0,
        debt_delta_cop: 0,
        wellbeing_delta: 0,
        consequence_text: 'Los cargos automáticos siguen descontándose de tu saldo.',
      },
    ],
  },
]

export function getDaySpec(scenario, day) {
  const customDays = Array.isArray(scenario.daysConfigJson) ? scenario.daysConfigJson : []
  const custom = customDays.find((d) => d.day === day)

  if (custom) {
    return {
      day,
      prompt: custom.prompt,
      options: custom.options.map((opt, idx) => ({
        id: opt.id ?? day * 100 + idx + 1,
        label: opt.label,
        balance_delta_cop: Number(opt.balance_delta_cop ?? 0),
        savings_delta_cop: Number(opt.savings_delta_cop ?? 0),
        debt_delta_cop: Number(opt.debt_delta_cop ?? 0),
        wellbeing_delta: Number(opt.wellbeing_delta ?? 0),
        consequence_text: opt.consequence_text ?? 'Decisión registrada en tu plan.',
      })),
    }
  }

  const template = DEFAULT_DAY_TEMPLATES[(day - 1) % DEFAULT_DAY_TEMPLATES.length]
  return {
    day,
    prompt: `Día ${day}: ${template.prompt}`,
    options: template.options.map((opt, idx) => ({
      id: day * 100 + idx + 1,
      ...opt,
    })),
  }
}

export function getScheduledDailyCashflow(scenario, day) {
  const dailyExpense = roundCop((scenario.fixedExpensesCop ?? 0) / TOTAL_SIMULATION_DAYS)
  const paydayBonus =
    day === 15 || day === 30 ? roundCop((scenario.monthlyIncomeCop ?? 0) / 2) : 0
  return roundCop(paydayBonus - dailyExpense)
}

export function formatSimulationState(sim, scenario) {
  const isCompleted = sim.status === 'COMPLETED'
  const daySpec = isCompleted ? null : getDaySpec(scenario, sim.currentDay)

  return {
    simulation_id: sim.id,
    scenario_id: scenario.id,
    scenario_title: scenario.title,
    status: sim.status,
    current_day: sim.currentDay,
    total_days: TOTAL_SIMULATION_DAYS,
    balance_cop: roundCop(sim.balanceCop),
    savings_cop: roundCop(sim.savingsCop),
    debt_cop: roundCop(sim.debtCop),
    wellbeing_score: sim.wellbeingScore,
    day_prompt: daySpec ? daySpec.prompt : 'Simulación de 30 días completada.',
    available_decisions: daySpec
      ? daySpec.options.map((opt) => ({
          id: opt.id,
          label: opt.label,
          balance_delta_cop: opt.balance_delta_cop,
          savings_delta_cop: opt.savings_delta_cop,
          debt_delta_cop: opt.debt_delta_cop,
          wellbeing_delta: opt.wellbeing_delta,
        }))
      : [],
  }
}

export function buildSimulationSummary(sim, scenario, decisionLogs) {
  const netWorth = roundCop(sim.balanceCop + sim.savingsCop - sim.debtCop)
  const baseline = Math.max(1, scenario.initialBalanceCop + scenario.monthlyIncomeCop)
  const liquidityRatio = Math.max(0, Math.min(1, netWorth / baseline))
  const savingsRatio = Math.max(0, Math.min(1, sim.savingsCop / Math.max(1, scenario.monthlyIncomeCop * 0.25)))
  const debtPenalty = sim.debtCop > 0 ? Math.min(25, Math.round((sim.debtCop / baseline) * 40)) : 0

  const rawScore =
    liquidityRatio * 40 + savingsRatio * 25 + (sim.wellbeingScore / 100) * 35 - debtPenalty
  const finalScore = Math.max(0, Math.min(100, Math.round(rawScore)))

  let financialHealthRating = 'CRITICAL'
  if (finalScore >= 80) financialHealthRating = 'EXCELLENT'
  else if (finalScore >= 60) financialHealthRating = 'GOOD'
  else if (finalScore >= 40) financialHealthRating = 'FAIR'

  const recommendations = []
  if (sim.balanceCop < 0) {
    recommendations.push('Tu saldo terminó en negativo; prioriza recortar gastos variables antes de asumir compromisos fijos.')
  }
  if (sim.savingsCop <= 0) {
    recommendations.push('Destina al menos un porcentaje fijo de cada quincena a tu fondo de ahorro desde el primer día.')
  }
  if (sim.debtCop > 0) {
    recommendations.push('Evita financiar gastos cotidianos a cuotas; los intereses reducen tu liquidez futura.')
  }
  if (sim.wellbeingScore < 50) {
    recommendations.push('Busca un equilibrio entre ahorro y bienestar personal para mantener hábitos financieros sostenibles.')
  }
  if (recommendations.length === 0) {
    recommendations.push('Excelente gestión mensual: mantuviste liquidez positiva, ahorro creciente y bajo endeudamiento.')
  }

  return {
    simulation_id: sim.id,
    scenario_id: scenario.id,
    scenario_title: scenario.title,
    status: sim.status,
    final_balance_cop: roundCop(sim.balanceCop),
    final_savings_cop: roundCop(sim.savingsCop),
    final_debt_cop: roundCop(sim.debtCop),
    final_wellbeing_score: sim.wellbeingScore,
    final_score: finalScore,
    financial_health_rating: financialHealthRating,
    recommendations,
    decision_log: decisionLogs.map((entry) => ({
      day: entry.day,
      decision_id: entry.decisionId,
      decision_label: entry.decisionLabel,
      consequence_text: entry.consequenceText,
      balance_delta_cop: roundCop(entry.balanceDeltaCop),
      savings_delta_cop: roundCop(entry.savingsDeltaCop),
      debt_delta_cop: roundCop(entry.debtDeltaCop),
      wellbeing_delta: entry.wellbeingDelta,
      balance_after_cop: roundCop(entry.balanceAfterCop),
    })),
  }
}
