import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Layers, Plus } from 'lucide-react'
import type { Bucket } from '@broke-agent/contracts'
import { Badge } from '../ui/Badge'
import { Button } from '../ui/Button'
import { Card, CardContent, CardHeader, CardTitle } from '../ui/Card'
import { Skeleton } from '../ui/Skeleton'
import {
  WalletPlanCreateModal,
  type PlanDraft,
} from './WalletPlanCreateModal'
import { useBook } from '../../providers/BookProvider'
import { usePlanRegion } from '../../hooks/usePlanRegion'
import { RegionNotice } from '../shared/RegionNotice'
import { openPlans } from '../../functions/bookPlans'
import { formatUsdc } from '../../functions/formatMicroUsdc'
import { planPath } from '../../data/dashboardNav'
import { AUTO_OPTIONS, RISK_OPTIONS } from '../../data/walletPlanOptions'
import { cn } from '../../lib/cn'

const HEAD =
  'border-b border-border font-mono text-[10px] uppercase tracking-wider text-fg-soft'

function statusTone(status: Bucket['status']) {
  if (status === 'active') return 'success' as const
  if (status === 'paused') return 'warning' as const
  return 'neutral' as const
}

function statusLabel(status: Bucket['status']) {
  if (status === 'active') return 'Live'
  if (status === 'paused') return 'Paused'
  return 'Ended'
}

function labelOf(
  options: readonly { value: string; label: string }[],
  value: string,
) {
  return options.find((o) => o.value === value)?.label ?? value
}

function sortPlans(buckets: readonly Bucket[]): Bucket[] {
  const rank = (s: Bucket['status']) =>
    s === 'active' ? 0 : s === 'paused' ? 1 : 2
  return [...buckets].sort((a, b) => {
    const d = rank(a.status) - rank(b.status)
    if (d !== 0) return d
    return a.name.localeCompare(b.name)
  })
}

function draftFrom(bucket: Bucket, name: string): PlanDraft {
  const cap = Number(bucket.permission.usdcCap) / 1_000_000
  return {
    name,
    risk: bucket.risk,
    automation: bucket.automation,
    capUsdc: String(cap > 0 ? cap : 500),
    periodDays: String(bucket.permission.periodDays || 30),
  }
}

export function PlansPanel() {
  const navigate = useNavigate()
  const {
    bucket,
    buckets,
    createNewBucket,
    selectBucket,
    busyKey,
    bookHydrating,
  } = useBook()

  const [createOpen, setCreateOpen] = useState(false)
  const [draft, setDraft] = useState<PlanDraft>(() =>
    draftFrom(bucket, `Plan ${buckets.length + 1}`),
  )
  const [revealKey, setRevealKey] = useState(0)

  const regionBlocked = usePlanRegion().data?.blocked ?? false
  const tableLoading = bookHydrating
  const busy = busyKey != null || bookHydrating
  const rows = sortPlans(buckets)
  const openCount = openPlans(buckets).length
  const endedCount = buckets.length - openCount
  const liveCount = buckets.filter((b) => b.status === 'active').length

  useEffect(() => {
    if (bookHydrating) return
    setRevealKey((n) => n + 1)
  }, [bookHydrating])

  const openCreate = () => {
    setDraft(draftFrom(bucket, `Plan ${buckets.length + 1}`))
    setCreateOpen(true)
  }

  const viewPlan = (id: string) => {
    void selectBucket(id)
      .then(() => navigate(planPath(id)))
      .catch(() => {
        /* toasted */
      })
  }

  return (
    <div className="space-y-4 animate-fade-in">
      <RegionNotice />
      <div
        className={cn(
          'grid gap-3 sm:grid-cols-3',
          tableLoading && 'table-soft-loading',
          !tableLoading && revealKey > 0 && 'table-soft-ready',
        )}
      >
        <Stat
          label="Open"
          value={tableLoading ? '—' : String(openCount)}
          hint="Ready to configure"
          loading={tableLoading}
        />
        <Stat
          label="Live spend"
          value={tableLoading ? '—' : String(liveCount)}
          hint="On-chain active"
          loading={tableLoading}
        />
        <Stat
          label="Ended"
          value={tableLoading ? '—' : String(endedCount)}
          hint="Archived in history"
          loading={tableLoading}
        />
      </div>

      <Card elevated className="relative overflow-hidden">
        {tableLoading ? (
          <div className="table-loader-track" aria-hidden>
            <div className="table-loader-fill" />
          </div>
        ) : null}

        <CardHeader className="flex flex-row flex-wrap items-start gap-3 pb-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-[10px] border border-border bg-surface-sunken text-fg">
            <Layers className="size-4" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <CardTitle>All plans</CardTitle>
            <p className="mt-0.5 text-sm text-fg-soft">
              Each plan has its own stocks, mix, risk, automation, and spend limit.
            </p>
          </div>
          <Button
            size="sm"
            disabled={busy || regionBlocked}
            onClick={openCreate}
            className="gap-1.5"
            data-tour="plan-create"
          >
            <Plus className="size-3.5" aria-hidden />
            New plan
          </Button>
        </CardHeader>

        <CardContent
          className="overflow-x-auto pb-5"
          aria-busy={tableLoading}
        >
          <div
            key={revealKey}
            className={cn(
              tableLoading && 'table-soft-loading',
              !tableLoading && 'table-soft-ready',
            )}
          >
            {tableLoading && rows.length === 0 ? (
              <PlansTableSkeleton />
            ) : rows.length === 0 ? (
              <div className="rounded-[10px] border border-dashed border-border px-4 py-10 text-center">
                <p className="font-mono text-sm font-semibold text-fg">
                  No plans yet
                </p>
                <p className="mx-auto mt-1 max-w-sm text-sm text-fg-soft">
                  Create a plan to set risk, automation, and a spend limit for
                  the agent.
                </p>
                <Button
                  size="sm"
                  className="mt-4"
                  disabled={busy || regionBlocked}
                  onClick={openCreate}
                >
                  New plan
                </Button>
              </div>
            ) : (
              <table className="w-full min-w-[720px] border-separate border-spacing-0 text-left">
                <thead>
                  <tr className={HEAD}>
                    <th className="py-2 pl-4 pr-3 font-medium">Plan</th>
                    <th className="py-2 pr-3 font-medium">Status</th>
                    <th className="py-2 pr-3 font-medium">Risk</th>
                    <th className="py-2 pr-3 font-medium">Automation</th>
                    <th className="py-2 pr-3 font-medium">Book</th>
                    <th className="py-2 pr-3 font-medium">Cap</th>
                    <th className="py-2 pl-3 pr-4 text-right font-medium">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((plan, index) => {
                    const ended = plan.status === 'closed'
                    return (
                      <tr
                        key={plan.id}
                        role="link"
                        tabIndex={tableLoading ? -1 : 0}
                        aria-label={`View ${plan.name || 'plan'}`}
                        className={cn(
                          'transition-colors',
                          '[&>td]:border-b [&>td]:border-border/70',
                          'last:[&>td]:border-b-0',
                          !tableLoading && 'animate-table-row-in',
                          busy
                            ? 'cursor-default'
                            : 'cursor-pointer hover:[&>td]:bg-fg/[0.03] focus-visible:[&>td]:bg-fg/[0.03] focus-visible:outline-none',
                          'hover:[&>td:first-child]:rounded-l-[8px] hover:[&>td:last-child]:rounded-r-[8px]',
                          'focus-visible:[&>td:first-child]:rounded-l-[8px] focus-visible:[&>td:last-child]:rounded-r-[8px]',
                        )}
                        style={
                          !tableLoading
                            ? { animationDelay: `${Math.min(index, 8) * 40}ms` }
                            : undefined
                        }
                        onClick={() => {
                          if (!busy) viewPlan(plan.id)
                        }}
                        onKeyDown={(e) => {
                          if (busy) return
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault()
                            viewPlan(plan.id)
                          }
                        }}
                      >
                        <td className="py-3 pl-4 pr-3 align-middle">
                          <p className="font-mono text-sm font-semibold tracking-tight text-fg">
                            {plan.name || 'Untitled'}
                          </p>
                        </td>
                        <td className="py-3 pr-3 align-middle">
                          <Badge tone={statusTone(plan.status)}>
                            {statusLabel(plan.status)}
                          </Badge>
                        </td>
                        <td className="py-3 pr-3 align-middle font-mono text-sm text-fg-soft">
                          {labelOf(RISK_OPTIONS, plan.risk)}
                        </td>
                        <td className="py-3 pr-3 align-middle font-mono text-sm text-fg-soft">
                          {labelOf(AUTO_OPTIONS, plan.automation)}
                        </td>
                        <td className="py-3 pr-3 align-middle font-mono text-sm tabular-nums text-fg">
                          ${formatUsdc(plan.usdcTotal)}
                        </td>
                        <td className="py-3 pr-3 align-middle font-mono text-sm tabular-nums text-fg">
                          {formatUsdc(plan.permission.usdcCap)}
                        </td>
                        <td className="py-3 pl-3 pr-4 align-middle">
                          <div className="flex justify-end">
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busy}
                              onClick={(e) => {
                                e.stopPropagation()
                                viewPlan(plan.id)
                              }}
                            >
                              {ended ? 'Review' : 'View'}
                            </Button>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            )}
          </div>
        </CardContent>
      </Card>

      <WalletPlanCreateModal
        open={createOpen}
        draft={draft}
        busy={busyKey === 'create'}
        onClose={() => setCreateOpen(false)}
        onChange={(patch) => setDraft((prev) => ({ ...prev, ...patch }))}
        onCreate={() => {
          void createNewBucket({
            name: draft.name.trim() || `Plan ${buckets.length + 1}`,
            risk: draft.risk,
            automation: draft.automation,
            usdcCapUsdc: Number(draft.capUsdc) || 500,
            periodDays: Number(draft.periodDays) || 30,
          })
            .then((id) => {
              setCreateOpen(false)
              navigate(planPath(id))
            })
            .catch(() => {
              /* toasted */
            })
        }}
      />
    </div>
  )
}

function PlansTableSkeleton() {
  return (
    <table className="w-full min-w-[720px] border-separate border-spacing-0 text-left">
      <thead>
        <tr className={HEAD}>
          <th className="py-2 pl-4 pr-3 font-medium">Plan</th>
          <th className="py-2 pr-3 font-medium">Status</th>
          <th className="py-2 pr-3 font-medium">Risk</th>
          <th className="py-2 pr-3 font-medium">Automation</th>
          <th className="py-2 pr-3 font-medium">Book</th>
          <th className="py-2 pr-3 font-medium">Cap</th>
          <th className="py-2 pl-3 pr-4 text-right font-medium">Actions</th>
        </tr>
      </thead>
      <tbody>
        {Array.from({ length: 3 }, (_, i) => (
          <tr key={i} className="[&>td]:border-b [&>td]:border-border/70">
            <td className="py-3 pl-4 pr-3">
              <Skeleton className="h-4 w-28" />
            </td>
            <td className="py-3 pr-3">
              <Skeleton className="h-5 w-14 rounded-full" />
            </td>
            <td className="py-3 pr-3">
              <Skeleton className="h-4 w-20" />
            </td>
            <td className="py-3 pr-3">
              <Skeleton className="h-4 w-16" />
            </td>
            <td className="py-3 pr-3">
              <Skeleton className="h-4 w-16" />
            </td>
            <td className="py-3 pr-3">
              <Skeleton className="h-4 w-14" />
            </td>
            <td className="py-3 pl-3 pr-4">
              <div className="flex justify-end">
                <Skeleton className="h-8 w-14 rounded-[8px]" />
              </div>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function Stat({
  label,
  value,
  hint,
  loading = false,
}: {
  label: string
  value: string
  hint: string
  loading?: boolean
}) {
  return (
    <div className="rounded-[10px] border border-border bg-surface px-4 py-3 shadow-panel">
      <p className="font-mono text-[10px] uppercase tracking-wider text-fg-soft">
        {label}
      </p>
      {loading ? (
        <Skeleton className="mt-2 h-8 w-12" />
      ) : (
        <p className="mt-1 font-mono text-2xl font-semibold tabular-nums tracking-tight text-fg">
          {value}
        </p>
      )}
      <p className="mt-0.5 text-[11px] text-fg-disabled">{hint}</p>
    </div>
  )
}
