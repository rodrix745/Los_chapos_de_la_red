import type { Bucket } from "../services/budget-service"

export const BUCKET_LABELS: Record<Bucket, string> = {
  NEEDS: "Needs",
  WANTS: "Wants",
  SAVINGS: "Savings",
}

const copFormatter = new Intl.NumberFormat("es-CO", {
  style: "currency",
  currency: "COP",
  maximumFractionDigits: 0,
})

export function formatCop(value: number) {
  return copFormatter.format(value)
}

export function currentMonth() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`
}
