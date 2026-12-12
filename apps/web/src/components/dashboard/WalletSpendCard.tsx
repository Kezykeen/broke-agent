import { ShieldCheck } from 'lucide-react'
import { Button } from '../ui/Button'
import { Card, CardContent, CardHeader, CardTitle } from '../ui/Card'
import { Input } from '../ui/Input'
import { Skeleton } from '../ui/Skeleton'
import { SpendStatusBadge } from './SpendStatusBadge'
import { CAP_PRESETS, PERIOD_PRESETS } from '../../data/walletPlanOptions'
import { spendPrimaryAction } from '../../functions/spendActionCopy'
import type { SpendLockReason } from '../../functions/spendLockReason'
import { cn } from '../../lib/cn'

export function WalletSpendCard({
  spend,
  spenderReady,
  capUsdc,
  periodDays,
  expiresLabel,
  busyKey,
  connected,
  planActive,
  planClosed = false,
  hasOnChainGrant,
  readOnly = false,
  onCapChange,
  onPeriodChange,
  onRenew,
  onPause,
}: {
  spend: SpendLockReason
  spenderReady: boolean
  capUsdc: string
  periodDays: string
  expiresLabel: string | null
  busyKey: string | null
  connected: boolean
  planActive: boolean
  /** Ended plans can still reopen via a fresh on-chain grant. */
  planClosed?: boolean
  hasOnChainGrant: boolean
  readOnly?: boolean
  onCapChange: (value: string) => void
  onPeriodChange: (value: string) => void
  onRenew: () => void
  onPause: () => void
}) {
  const capNum = Number(capUsdc) || 0
  const periodNum = Number(periodDays) || 0
  const renewing = busyKey === 'renew'
  const pausing = busyKey === 'pause'
  const primary = spendPrimaryAction({
    closed: planClosed,
    hasOnChainGrant,
    spend,
  })
  const inputsLocked = readOnly && !planClosed
  const pauseDisabled =
    !planActive || planClosed || busyKey != null || !hasOnChainGrant

  return (
    <Card elevated className="h-full" data-tour="spend-limit">
      <CardHeader className="flex flex-row items-start justify-between gap-3 pb-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-[10px] border border-border bg-surface-sunken text-fg">
            <ShieldCheck className="size-4" aria-hidden />
          </span>
          <div className="min-w-0">
            <CardTitle>Spend limit</CardTitle>
            <p className="mt-0.5 text-sm text-fg-soft">
              {planClosed
                ? 'Authorize a new period to reopen this plan for trades.'
                : readOnly
                  ? 'Ended plans keep their last cap for reference.'
                  : hasOnChainGrant
                    ? 'Raise or lower the cap — updates revoke the live grant, then authorize a new one.'
                    : 'Cap what the agent may spend this period.'}
            </p>
          </div>
        </div>
        <SpendStatusBadge
          spend={spend}
          tone={spend.locked ? 'danger' : 'success'}
        />
      </CardHeader>
      <CardContent className="mt-2 space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <span className="font-mono text-[11px] uppercase tracking-wider text-fg-soft">
              USDC cap
            </span>
            <Input
              type="number"
              min={1}
              step={10}
              value={capUsdc}
              onChange={(e) => onCapChange(e.target.value)}
              aria-label="USDC cap"
              disabled={inputsLocked || renewing}
            />
            {!inputsLocked && (
              <div className="flex flex-wrap gap-1.5">
                {CAP_PRESETS.map((n) => (
                  <PresetChip
                    key={n}
                    label={`${n}`}
                    active={capNum === n}
                    onClick={() => onCapChange(String(n))}
                  />
                ))}
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <span className="font-mono text-[11px] uppercase tracking-wider text-fg-soft">
              Period (days)
            </span>
            <Input
              type="number"
              min={1}
              max={90}
              value={periodDays}
              onChange={(e) => onPeriodChange(e.target.value)}
              aria-label="Period in days"
              disabled={inputsLocked || renewing}
            />
            {!inputsLocked && (
              <div className="flex flex-wrap gap-1.5">
                {PERIOD_PRESETS.map((n) => (
                  <PresetChip
                    key={n}
                    label={`${n}d`}
                    active={periodNum === n}
                    onClick={() => onPeriodChange(String(n))}
                  />
                ))}
              </div>
            )}
          </div>
        </div>

        <p className="mt-4 font-mono text-[11px] text-fg-disabled">
          {planClosed
            ? expiresLabel
              ? `Ended · last period ran until ${expiresLabel}`
              : 'Ended — activate a new spend period to trade again'
            : !expiresLabel
              ? 'No on-chain limit yet — activate spend to set expiry'
              : spend.locked
                ? `Locked · was set to expire ${expiresLabel}`
                : `Active until ${expiresLabel}`}
        </p>

        {!readOnly || planClosed ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              loading={renewing}
              disabled={!connected || !spenderReady || busyKey != null}
              onClick={onRenew}
            >
              {renewing ? primary.loadingLabel : primary.label}
            </Button>
            <Button
              size="sm"
              variant="outline"
              loading={pausing}
              disabled={pauseDisabled}
              onClick={onPause}
            >
              {pausing ? 'Pausing…' : 'Pause spending'}
            </Button>
          </div>
        ) : null}
      </CardContent>
    </Card>
  )
}

function PresetChip({
  label,
  active,
  onClick,
}: {
  label: string
  active: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'rounded-[6px] border px-2.5 py-1 font-mono text-[11px] transition-colors',
        active
          ? 'border-brand bg-brand-soft text-brand'
          : 'border-border bg-bg text-fg-soft hover:border-border-strong hover:text-fg',
      )}
    >
      {label}
    </button>
  )
}

export function WalletSpendCardSkeleton() {
  return (
    <Card elevated className="h-full" role="status" aria-label="Loading spend limit">
      <CardHeader className="flex flex-row items-start justify-between gap-3 pb-3">
        <div className="flex min-w-0 items-start gap-3">
          <Skeleton className="size-9 shrink-0 rounded-[10px]" />
          <div className="min-w-0 space-y-2 pt-0.5">
            <Skeleton className="h-5 w-28" />
            <Skeleton className="h-3.5 w-52 max-w-full" />
          </div>
        </div>
        <Skeleton className="h-6 w-24 rounded-full" />
      </CardHeader>
      <CardContent className="mt-2 space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Skeleton className="h-3 w-16" />
            <Skeleton className="h-10 w-full rounded-[8px]" />
            <div className="flex gap-1.5">
              <Skeleton className="h-7 w-10 rounded-[6px]" />
              <Skeleton className="h-7 w-10 rounded-[6px]" />
              <Skeleton className="h-7 w-10 rounded-[6px]" />
            </div>
          </div>
          <div className="space-y-1.5">
            <Skeleton className="h-3 w-20" />
            <Skeleton className="h-10 w-full rounded-[8px]" />
            <div className="flex gap-1.5">
              <Skeleton className="h-7 w-10 rounded-[6px]" />
              <Skeleton className="h-7 w-10 rounded-[6px]" />
              <Skeleton className="h-7 w-10 rounded-[6px]" />
            </div>
          </div>
        </div>
        <Skeleton className="mt-4 h-3 w-56" />
        <div className="flex gap-2">
          <Skeleton className="h-8 w-28 rounded-[8px]" />
          <Skeleton className="h-8 w-32 rounded-[8px]" />
        </div>
      </CardContent>
    </Card>
  )
}
