import { Layers, Pencil } from 'lucide-react'
import type { Bucket } from '@broke-agent/contracts'
import { Badge } from '../ui/Badge'
import { Button } from '../ui/Button'
import { Card, CardContent, CardHeader, CardTitle } from '../ui/Card'
import { Input } from '../ui/Input'
import { Modal } from '../ui/Modal'
import { Skeleton } from '../ui/Skeleton'
import { PlanPolicyPicker } from './PlanPolicyPicker'
import { AUTO_OPTIONS, RISK_OPTIONS } from '../../data/walletPlanOptions'
import { allocationTone } from '../../data/allocationTones'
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
  const saving = busyKey === 'save'
  const riskLabel =
    RISK_OPTIONS.find((o) => o.value === bucket.risk)?.label ?? bucket.risk
  const autoLabel =
    AUTO_OPTIONS.find((o) => o.value === bucket.automation)?.label ??
    bucket.automation

  return (
    <>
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
              {riskLabel} · {autoLabel}
            </p>
          </div>
          {!closed && (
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
        <CardContent className="space-y-3">
          {bucket.allocations.length > 0 ? (
            <div
              className="flex h-2 overflow-hidden rounded-full bg-neutral-tertiary"
              role="img"
              aria-label="Saved mix"
            >
              {bucket.allocations.map((row, i) => (
                <div
                  key={row.companyId}
                  className="h-full"
                  style={{
                    width: `${Math.max(row.pct, 0)}%`,
                    background: allocationTone(i),
                  }}
                />
              ))}
            </div>
          ) : null}
          <ul className="flex flex-wrap gap-x-3 gap-y-1">
            {bucket.allocations.map((row, i) => (
              <li key={row.companyId} className="flex items-center gap-1.5 text-[11px] text-fg-soft">
                <span
                  className="size-1.5 rounded-full"
                  style={{ background: allocationTone(i) }}
                  aria-hidden
                />
                <span className="font-mono text-fg">
                  {companyById(row.companyId)?.ticker ?? row.companyId}
                </span>
                <span className="tabular-nums">{row.pct}%</span>
              </li>
            ))}
          </ul>
          {closed ? (
            <p className="text-[11px] text-fg-disabled">
              This plan is ended. Reopen it with a new spend period, or create a new plan.
            </p>
          ) : null}
        </CardContent>
      </Card>

      <Modal
        open={editing}
        title="Edit plan"
        description="Name, risk, and automation for this plan."
        onClose={onCancelEdit}
        dismissible={!saving}
        size="xl"
      >
        <div className="space-y-4">
          <label className="block space-y-1.5">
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
          <PlanPolicyPicker
            risk={risk}
            automation={automation}
            disabled={saving}
            onRiskChange={onRiskChange}
            onAutomationChange={onAutomationChange}
          />
          <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
            <Button size="sm" loading={saving} onClick={onSave}>
              {saving ? 'Saving…' : 'Save changes'}
            </Button>
            <Button size="sm" variant="ghost" disabled={saving} onClick={onCancelEdit}>
              Cancel
            </Button>
          </div>
        </div>
      </Modal>
    </>
  )
}

export function WalletPlanDetailSkeleton() {
  return (
    <Card elevated role="status" aria-label="Loading plan details">
      <CardHeader className="flex flex-row items-start gap-3 pb-3">
        <Skeleton className="size-9 rounded-[10px]" />
        <div className="min-w-0 flex-1 space-y-2 pt-0.5">
          <Skeleton className="h-5 w-44" />
          <Skeleton className="h-3.5 w-40 max-w-full" />
        </div>
        <Skeleton className="h-8 w-16 rounded-[8px]" />
      </CardHeader>
      <CardContent>
        <Skeleton className="h-2 w-full rounded-full" />
      </CardContent>
    </Card>
  )
}
