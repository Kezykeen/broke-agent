import { Layers } from 'lucide-react'
import type { Bucket } from '@broke-agent/contracts'
import { Button } from '../ui/Button'
import { Card, CardContent, CardHeader, CardTitle } from '../ui/Card'
import { Input } from '../ui/Input'
import { Select } from '../ui/Select'
import { Skeleton } from '../ui/Skeleton'
import { AUTO_OPTIONS, RISK_OPTIONS } from '../../data/walletPlanOptions'
import { companyById } from '../../data/companies'
import { cn } from '../../lib/cn'

const BAR_TONES = [
  'bg-brand',
  'bg-[#0052ff]',
  'bg-[#6ea8ff]',
  'bg-brand/60',
  'bg-[#003ec9]',
] as const

export function WalletPlanCard({
  name,
  risk,
  automation,
  allocations,
  busyKey,
  loading = false,
  onNameChange,
  onRiskChange,
  onAutomationChange,
  onSave,
  onFresh,
}: {
  name: string
  risk: Bucket['risk']
  automation: Bucket['automation']
  allocations: Bucket['allocations']
  busyKey: string | null
  loading?: boolean
  onNameChange: (value: string) => void
  onRiskChange: (value: Bucket['risk']) => void
  onAutomationChange: (value: Bucket['automation']) => void
  onSave: () => void
  onFresh: () => void
}) {
  if (loading) return <WalletPlanCardSkeleton />

  const totalPct = allocations.reduce((sum, a) => sum + a.pct, 0)

  return (
    <Card elevated>
      <CardHeader className="flex flex-row items-start gap-3 pb-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-[10px] border border-border bg-surface-sunken text-fg">
          <Layers className="size-4" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <CardTitle>Plan · {name || 'Untitled'}</CardTitle>
          <p className="mt-0.5 text-sm text-fg-soft">
            Name, risk, and how hands-off the agent should be.
          </p>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div>
          <div className="mb-2 flex items-end justify-between gap-2">
            <p className="font-mono text-[11px] uppercase tracking-wider text-fg-soft">
              Allocations
            </p>
            {allocations.length > 0 && (
              <p className="font-mono text-[11px] tabular-nums text-fg-disabled">
                {totalPct}%
              </p>
            )}
          </div>

          {allocations.length === 0 ? (
            <p className="rounded-[10px] border border-dashed border-border px-4 py-5 text-center text-sm text-fg-soft">
              No stocks yet — pick a watch list in Settings.
            </p>
          ) : (
            <div className="space-y-3">
              <div
                className="flex h-3 overflow-hidden rounded-full bg-neutral-tertiary"
                role="img"
                aria-label={`Allocation mix totaling ${totalPct} percent`}
              >
                {allocations.map((a, i) => (
                  <div
                    key={a.companyId}
                    className={cn(
                      'h-full min-w-0 transition-[width]',
                      BAR_TONES[i % BAR_TONES.length],
                    )}
                    style={{ width: `${Math.max(a.pct, 0)}%` }}
                    title={`${companyById(a.companyId)?.ticker ?? a.companyId} ${a.pct}%`}
                  />
                ))}
              </div>
              <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
                {allocations.map((a, i) => {
                  const c = companyById(a.companyId)
                  return (
                    <li
                      key={a.companyId}
                      className="flex items-center gap-3 rounded-[10px] border border-border bg-surface-sunken/50 px-3 py-2.5"
                    >
                      <span
                        className={cn(
                          'size-2.5 shrink-0 rounded-full',
                          BAR_TONES[i % BAR_TONES.length],
                        )}
                        aria-hidden
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block font-mono text-sm font-semibold tracking-tight text-fg">
                          {c?.ticker ?? a.companyId}
                        </span>
                        <span className="block truncate text-[11px] text-fg-soft">
                          {c?.name ?? '—'}
                        </span>
                      </span>
                      <span className="shrink-0 font-mono text-base font-semibold tabular-nums text-brand">
                        {a.pct}%
                      </span>
                    </li>
                  )
                })}
              </ul>
            </div>
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="block space-y-1.5 sm:col-span-2">
            <span className="font-mono text-[11px] uppercase tracking-wider text-fg-soft">
              Name
            </span>
            <Input
              value={name}
              onChange={(e) => onNameChange(e.target.value)}
              placeholder="Core book"
            />
          </label>
          <div className="block space-y-1.5">
            <span className="font-mono text-[11px] uppercase tracking-wider text-fg-soft">
              Risk
            </span>
            <Select
              aria-label="Risk"
              value={risk}
              options={RISK_OPTIONS}
              onChange={(v) => onRiskChange(v as Bucket['risk'])}
            />
          </div>
          <div className="block space-y-1.5">
            <span className="font-mono text-[11px] uppercase tracking-wider text-fg-soft">
              Automation
            </span>
            <Select
              aria-label="Automation"
              value={automation}
              options={AUTO_OPTIONS}
              onChange={(v) => onAutomationChange(v as Bucket['automation'])}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
          <Button size="sm" disabled={busyKey != null} onClick={onSave}>
            Save plan
          </Button>
          <Button
            size="sm"
            variant="secondary"
            disabled={busyKey != null}
            onClick={onFresh}
          >
            Start fresh plan
          </Button>
          <p className="w-full text-[11px] text-fg-disabled sm:ml-auto sm:w-auto sm:text-right">
            Fresh plan clears positions and pauses spending until you renew.
          </p>
        </div>
      </CardContent>
    </Card>
  )
}

function WalletPlanCardSkeleton() {
  return (
    <Card elevated role="status" aria-label="Loading plan">
      <CardHeader className="flex flex-row items-start gap-3 pb-3">
        <Skeleton className="size-9 rounded-[10px]" />
        <div className="min-w-0 flex-1 space-y-2 pt-0.5">
          <Skeleton className="h-5 w-44" />
          <Skeleton className="h-3.5 w-64 max-w-full" />
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div>
          <div className="mb-2 flex items-end justify-between gap-2">
            <Skeleton className="h-2.5 w-20" />
            <Skeleton className="h-2.5 w-8" />
          </div>
          <div className="space-y-3">
            <Skeleton className="h-3 w-full rounded-full" />
            <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
              {Array.from({ length: 3 }, (_, i) => (
                <li
                  key={i}
                  className="flex items-center gap-3 rounded-[10px] border border-border bg-surface-sunken/50 px-3 py-2.5"
                >
                  <Skeleton className="size-2.5 shrink-0 rounded-full" />
                  <span className="min-w-0 flex-1 space-y-1.5">
                    <Skeleton className="h-3.5 w-12" />
                    <Skeleton className="h-2.5 w-20" />
                  </span>
                  <Skeleton className="h-4 w-9" />
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1.5 sm:col-span-2">
            <Skeleton className="h-2.5 w-10" />
            <Skeleton className="h-9 w-full rounded-[8px]" />
          </div>
          <div className="space-y-1.5">
            <Skeleton className="h-2.5 w-10" />
            <Skeleton className="h-9 w-full rounded-[8px]" />
          </div>
          <div className="space-y-1.5">
            <Skeleton className="h-2.5 w-16" />
            <Skeleton className="h-9 w-full rounded-[8px]" />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
          <Skeleton className="h-8 w-[5.5rem] rounded-[8px]" />
          <Skeleton className="h-8 w-[7.5rem] rounded-[8px]" />
          <Skeleton className="ml-auto hidden h-2.5 w-56 sm:block" />
        </div>
      </CardContent>
    </Card>
  )
}
