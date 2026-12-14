// Simulations views: shape API responses. No queries, no business rules.
import { TOTAL_SIMULATION_DAYS, roundCop } from '../models/engine.js'

export function scenarioView(row) {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    difficulty: row.difficulty,
    initial_balance_cop: roundCop(row.initialBalanceCop),
    monthly_income_cop: roundCop(row.monthlyIncomeCop),
    fixed_expenses_cop: roundCop(row.fixedExpensesCop),
  }
}

// Current state of a simulation; `daySpec` is null once the month is completed.
export function stateView(sim, scenario, daySpec) {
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

export function decisionResultView(result, updatedSim, scenario, daySpec) {
  return {
    simulation_id: result.simulationId,
    day_completed: result.dayCompleted,
    decision_applied: result.decisionApplied,
    impact: result.impact,
    updated_state: stateView(updatedSim, scenario, daySpec),
  }
}

export function summaryView(sim, scenario, decisionLogs, score) {
  return {
    simulation_id: sim.id,
    scenario_id: scenario.id,
    scenario_title: scenario.title,
    status: sim.status,
    final_balance_cop: roundCop(sim.balanceCop),
    final_savings_cop: roundCop(sim.savingsCop),
    final_debt_cop: roundCop(sim.debtCop),
    final_wellbeing_score: sim.wellbeingScore,
    final_score: score.finalScore,
    financial_health_rating: score.financialHealthRating,
    recommendations: score.recommendations,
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

export function adminScenarioView(row) {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    difficulty: row.difficulty,
    initial_balance_cop: roundCop(row.initialBalanceCop),
    monthly_income_cop: roundCop(row.monthlyIncomeCop),
    fixed_expenses_cop: roundCop(row.fixedExpensesCop),
    status: row.status,
    days: row.daysConfigJson,
  }
}
