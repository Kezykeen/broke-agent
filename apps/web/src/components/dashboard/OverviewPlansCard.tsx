import { useNavigate } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { Badge } from '../ui/Badge'
import { Button } from '../ui/Button'
import { Card, CardContent, CardHeader, CardTitle } from '../ui/Card'
import { Skeleton } from '../ui/Skeleton'
import { useBook } from '../../providers/BookProvider'
import { overviewPlanRows } from '../../functions/overviewPlans'
import { formatUsdc } from '../../functions/formatMicroUsdc'
import { planPath } from '../../data/dashboardNav'
import { RISK_OPTIONS } from '../../data/walletPlanOptions'
import { cn } from '../../lib/cn'

const MIX_TONES = [
  'bg-brand',
  'bg-brand/70',
  'bg-brand/45',
  'bg-[color-mix(in_srgb,var(--brand)_28%,var(--fg-soft))]',
  'bg-fg-soft/55',
]

function riskLabel(risk: string) {
  return RISK_OPTIONS.find((option) => option.value === risk)?.label ?? risk
}

/** Overview stand-in for wallet-wide allocations: each plan keeps its own mix. */
export function OverviewPlansCard({ onOpenPlans }: { onOpenPlans?: () => void }) {
  const navigate = useNavigate()
  const { buckets, bookHydrating } = useBook()
  const plans = overviewPlanRows(buckets)

  return (
    <Card className={cn('flex h-full flex-col', bookHydrating && 'min-h-[158px] overflow-hidden')}>
      <CardHeader className="flex flex-row items-center justify-between gap-3">
        <div>
          <CardTitle>Plans</CardTitle>
          <p className="mt-0.5 text-xs text-fg-soft">Stocks and weights stay with each plan</p>
        </div>
        {bookHydrating ? (
          <Skeleton className="h-5 w-10 rounded-[6px]" />
        ) : (
          <Badge tone="neutral" className="normal-case tracking-normal">
            {plans.length} open
          </Badge>
        )}
      </CardHeader>
      <CardContent className={cn('flex flex-1 flex-col', !bookHydrating && 'min-h-[5.75rem]')}>
        {bookHydrating ? (
          <ul className="space-y-4" role="status" aria-label="Loading plans">
            {Array.from({ length: 2 }, (_, i) => (
              <li key={i} className="space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <Skeleton className="h-4 w-24" />
                  <Skeleton className="h-3 w-16" />
                </div>
                <Skeleton className="h-1.5 w-full rounded-full" />
                <Skeleton className="h-3 w-40" />
              </li>
            ))}
          </ul>
        ) : plans.length === 0 ? (
          <div className="flex flex-1 flex-col items-start justify-center gap-3">
            <p className="text-sm text-fg-soft">Create a plan to choose stocks and set its allocation.</p>
            <Button size="sm" variant="outline" onClick={onOpenPlans}>
              Open plans
              <ArrowRight className="size-3.5" aria-hidden />
            </Button>
          </div>
        ) : (
          <ul className="max-h-[15.5rem] space-y-3 overflow-y-auto overscroll-contain pr-1">
            {plans.map((plan) => (
              <li key={plan.id}>
                <button
                  type="button"
                  onClick={() => navigate(planPath(plan.id))}
                  className="w-full rounded-[12px] border border-border/80 bg-surface-sunken/35 px-3.5 py-3 text-left transition-colors hover:border-border-strong hover:bg-surface-raised"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-fg">{plan.name}</p>
                      <p className="mt-0.5 font-mono text-[11px] text-fg-soft">
                        {riskLabel(plan.risk)} · {formatUsdc(plan.cashLeft)} cash
                      </p>
                    </div>
                    <Badge
                      tone={plan.status === 'paused' ? 'warning' : 'success'}
                      className="shrink-0 normal-case tracking-normal"
                    >
                      {plan.status === 'paused' ? 'Paused' : 'Live'}
                    </Badge>
                  </div>
                  {plan.mix.length === 0 ? (
                    <p className="mt-2 text-xs text-fg-soft">No stocks on this plan yet</p>
                  ) : (
                    <>
                      <div
                        className="mt-3 flex h-1.5 overflow-hidden rounded-full bg-neutral-tertiary"
                        aria-hidden
                      >
                        {plan.mix.map((item, index) => (
                          <span
                            key={item.companyId}
                            className={cn('h-full', MIX_TONES[index % MIX_TONES.length])}
                            style={{ width: `${Math.max(item.pct, 0)}%` }}
                          />
                        ))}
                      </div>
                      <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 font-mono text-[11px] text-fg-soft">
                        {plan.mix.map((item) => (
                          <span key={item.companyId}>
                            {item.ticker} {item.pct}%
                          </span>
                        ))}
                      </p>
                    </>
                  )}
                </button>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}
