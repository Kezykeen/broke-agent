import { Layers, Pencil } from 'lucide-react'
import type { Bucket } from '@broke-agent/contracts'
import { Badge } from '../ui/Badge'
import { Button } from '../ui/Button'
import { Card, CardContent, CardHeader, CardTitle } from '../ui/Card'
import { Input } from '../ui/Input'
import { Select } from '../ui/Select'
import { Skeleton } from '../ui/Skeleton'
import { allocationTone } from '../../data/allocationTones'
import { AUTO_OPTIONS, RISK_OPTIONS } from '../../data/walletPlanOptions'
import { companyById } from '../../data/companies'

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

export function WalletPlanDetail({
  bucket,
  name,
  risk,
  automation,
  editing,
  busyKey,
  loading = false,
  onNameChange,
  onRiskChange,
  onAutomationChange,
  onStartEdit,
  onCancelEdit,
  onSave,
}: {
  bucket: Bucket
  name: string
  risk: Bucket['risk']
  automation: Bucket['automation']
  editing: boolean
  busyKey: string | null
  loading?: boolean
  onNameChange: (value: string) => void
  onRiskChange: (value: Bucket['risk']) => void
  onAutomationChange: (value: Bucket['automation']) => void
  onStartEdit: () => void
  onCancelEdit: () => void
  onSave: () => void
}) {
  if (loading) return <WalletPlanDetailSkeleton />

  const closed = bucket.status === 'closed'
  const totalPct = bucket.allocations.reduce((sum, a) => sum + a.pct, 0)
  const saving = busyKey === 'save'
  const riskLabel =
    RISK_OPTIONS.find((o) => o.value === bucket.risk)?.label ?? bucket.risk
  const autoLabel =
    AUTO_OPTIONS.find((o) => o.value === bucket.automation)?.label ??
    bucket.automation

  return (
    <Card elevated>
      <CardHeader className="flex flex-row items-start gap-3 pb-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-[10px] border border-border bg-surface-sunken text-fg">
          <Layers className="size-4" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle>{bucket.name || 'Untitled'}</CardTitle>
            <Badge tone={statusTone(bucket.status)}>
              {statusLabel(bucket.status)}
            </Badge>
          </div>
          <p className="mt-0.5 text-sm text-fg-soft">
            {editing
              ? 'Update name, risk, and automation.'
              : `${riskLabel} · ${autoLabel}`}
          </p>
        </div>
        {!editing && !closed && (
          <Button
            size="sm"
            variant="outline"
            disabled={busyKey != null}
            onClick={onStartEdit}
          >
            <Pencil className="size-3.5" aria-hidden />
            Edit
          </Button>
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        <div>
          <div className="mb-2 flex items-end justify-between gap-2">
            <p className="font-mono text-[11px] uppercase tracking-wider text-fg-soft">
              Allocations
            </p>
            {bucket.allocations.length > 0 && (
              <p className="font-mono text-[11px] tabular-nums text-fg-disabled">
                {totalPct}%
              </p>
            )}
          </div>

          {bucket.allocations.length === 0 ? (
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
                {bucket.allocations.map((a, i) => (
                  <div
                    key={a.companyId}
                    className="h-full min-w-0 transition-[width]"
                    style={{
                      width: `${Math.max(a.pct, 0)}%`,
                      background: allocationTone(i),
                    }}
                    title={`${companyById(a.companyId)?.ticker ?? a.companyId} ${a.pct}%`}
                  />
                ))}
              </div>
              <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
                {bucket.allocations.map((a, i) => {
                  const c = companyById(a.companyId)
                  const tone = allocationTone(i)
                  return (
                    <li
                      key={a.companyId}
                      className="flex items-center gap-3 rounded-[10px] bg-surface-sunken/40 px-3 py-2.5"
                    >
                      <span
                        className="size-2.5 shrink-0 rounded-full"
                        style={{ background: tone }}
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
                      <span
                        className="shrink-0 font-mono text-base font-semibold tabular-nums"
                        style={{ color: tone }}
                      >
                        {a.pct}%
                      </span>
                    </li>
                  )
                })}
              </ul>
            </div>
          )}
        </div>

        {editing ? (
          <>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <label className="block space-y-1.5 sm:col-span-2">
                <span className="font-mono text-[11px] uppercase tracking-wider text-fg-soft">
                  Name
                </span>
                <Input
                  value={name}
                  onChange={(e) => onNameChange(e.target.value)}
                  placeholder="Core book"
                  disabled={saving}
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
                  disabled={saving}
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
                  onChange={(v) =>
                    onAutomationChange(v as Bucket['automation'])
                  }
                  disabled={saving}
                />
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
              <Button size="sm" loading={saving} onClick={onSave}>
                {saving ? 'Saving…' : 'Save changes'}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={saving}
                onClick={onCancelEdit}
              >
                Cancel
              </Button>
            </div>
          </>
        ) : closed ? (
          <p className="border-t border-border pt-3 text-[11px] text-fg-disabled">
            This plan is ended. Create a new plan to trade again, or review it
            from history.
          </p>
        ) : null}
      </CardContent>
    </Card>
  )
}

function WalletPlanDetailSkeleton() {
  return (
    <Card elevated role="status" aria-label="Loading plan">
      <CardHeader className="flex flex-row items-start gap-3 pb-3">
        <Skeleton className="size-9 rounded-[10px]" />
        <div className="min-w-0 flex-1 space-y-2 pt-0.5">
          <Skeleton className="h-5 w-44" />
          <Skeleton className="h-3.5 w-64 max-w-full" />
        </div>
      </CardHeader>
      <CardContent>
        <Skeleton className="h-3 w-full rounded-full" />
      </CardContent>
    </Card>
  )
}
