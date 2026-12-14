import type { CSSProperties } from 'react'

export type BudgetAllocation = {
  bucket: 'needs' | 'wants' | 'savings'
  label: string
  percentage: number
}

type BudgetDistributionChartProps = {
  allocations: BudgetAllocation[]
  language?: 'en' | 'es'
}

export function BudgetDistributionChart({ allocations, language = 'es' }: BudgetDistributionChartProps) {
  const segments: Array<BudgetAllocation & { from: number; to: number; labelLeft: number; labelTop: number }> = []
  let allocated = 0
  for (const allocation of allocations) {
    const { percentage } = allocation
    const start = allocated
    allocated += percentage
    const gap = percentage === 100 ? 0 : Math.min(0.35, percentage / 4)
    const angle = (start + percentage / 2) * Math.PI / 50

    segments.push({
      ...allocation,
      from: start + gap,
      to: allocated - gap,
      labelLeft: 50 + 45 * Math.cos(angle),
      labelTop: 50 + 45 * Math.sin(angle),
    })
  }

  return (
    <div className="budget-distribution">
      <div className="budget-distribution__chart" aria-hidden="true">
        <div className="budget-distribution__ring">
          {segments.filter(({ percentage }) => percentage > 0).map(({ bucket, from, to }) => (
            <div
              key={bucket}
              className="budget-distribution__segment budget-allocation-paint"
              data-bucket={bucket}
              style={{ '--segment-start': from + '%', '--segment-end': to + '%' } as CSSProperties}
            />
          ))}
        </div>
        <div className="budget-distribution__total">
          <strong>{allocated}%</strong>
          <span>{language === 'en' ? 'of your income' : 'de tu ingreso'}</span>
        </div>
        {segments.filter(({ percentage }) => percentage >= 8).map(({ bucket, percentage, labelLeft, labelTop }) => (
          <span
            key={bucket}
            className="budget-distribution__marker"
            style={{ left: labelLeft + '%', top: labelTop + '%' }}
          >
            {percentage}%
          </span>
        ))}
      </div>
      <h2 className="budget-preview__card-title">{language === 'en' ? 'Your money, with a purpose.' : <>Tu dinero,<br />con un propósito.</>}</h2>
      <ul className="budget-distribution__legend" aria-label={language === 'en' ? 'Income allocation' : 'Distribución del ingreso'}>
        {allocations.map(({ bucket, label, percentage }) => (
          <li key={bucket}>
            <strong>{percentage}%</strong>
            <span>{label}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
