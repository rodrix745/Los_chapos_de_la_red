import { api } from "../../../api"

export type SimulationScenario = {
  id: number
  title: string
  description: string
  difficulty: string
  initial_balance_cop: number
  monthly_income_cop: number
  fixed_expenses_cop: number
}

export type DecisionOption = {
  id: number
  label: string
  balance_delta_cop: number
  savings_delta_cop: number
  debt_delta_cop: number
  wellbeing_delta: number
}

export type SimulationState = {
  simulation_id: number
  scenario_id: number
  scenario_title: string
  status: "IN_PROGRESS" | "COMPLETED"
  current_day: number
  total_days: number
  balance_cop: number
  savings_cop: number
  debt_cop: number
  wellbeing_score: number
  day_prompt: string
  available_decisions: DecisionOption[]
}

export type DecisionResult = {
  decision_applied: { id: number; label: string; consequence_text: string }
  updated_state: SimulationState
}

export type SimulationSummary = {
  final_balance_cop: number
  final_savings_cop: number
  final_debt_cop: number
  final_score: number
  financial_health_rating: string
  recommendations: string[]
}

export function listScenarios(signal?: AbortSignal) {
  return api<SimulationScenario[]>("/simulations/scenarios", { signal })
}

export function getActiveSimulation(signal?: AbortSignal) {
  return api<{ id: number | null }>("/users/me/active-simulation", { signal })
}

export function getSimulation(simulationId: number, signal?: AbortSignal) {
  return api<SimulationState>(`/simulations/${simulationId}`, { signal })
}

export function startSimulation(scenarioId: number, signal?: AbortSignal) {
  return api<SimulationState>("/simulations", {
    method: "POST",
    body: { scenario_id: scenarioId },
    signal,
  })
}

// The decision must target the simulation's current day (BR-29).
export function submitDecision(simulationId: number, day: number, decisionId: number) {
  return api<DecisionResult>(`/simulations/${simulationId}/decisions`, {
    method: "POST",
    body: { day, decision_id: decisionId },
  })
}

export function getSimulationSummary(simulationId: number, signal?: AbortSignal) {
  return api<SimulationSummary>(`/simulations/${simulationId}/summary`, { signal })
}
