import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Badge } from '../ui/Badge'
import { Button } from '../ui/Button'
import { Card, CardContent, CardHeader, CardTitle } from '../ui/Card'
import { PanelEmptyState } from '../shared/PanelEmptyState'
import { useBook } from '../../providers/BookProvider'
import { companyById } from '../../data/companies'
import { appPath } from '../../data/dashboardNav'
import { formatUsdc } from '../../functions/formatMicroUsdc'
import { openPlans } from '../../functions/bookPlans'
import {
  overviewSpend,
  planSpendLooksReady,
} from '../../functions/overviewWallet'
import {
  intentFailure,
  intentReason,
  intentStatusDetail,
  intentStatusLabel,
} from '../../functions/intentCopy'
import type { OrderIntent } from '@broke-agent/contracts'
import { failureDetails } from '../../functions/intentCopy'
import { useToast } from '../../providers/ToastProvider'

function intentTone(state: string) {
  if (state === 'confirmed') return 'success' as const
  if (state === 'created' || state === 'submitting' || state === 'submitted')
    return 'warning' as const
  if (state === 'rejected' || state === 'failed' || state === 'expired')
    return 'danger' as const
  return 'neutral' as const
}

export function ApprovalsPanel() {
  const navigate = useNavigate()
  const {
    buckets,
    activeBucketId,
    intents,
    trades,
    approveIntent,
    dismissPending,
    retryIntent,
    busyKey,
    snapshot,
    capSpendOffsetByBucket,
  } = useBook()
  const toast = useToast()

  const isAcknowledged = (trace: string[]) =>
    trace.some(
      (t) =>
        t.includes('dismissed by user') || t.includes('acknowledged'),
    )

  const openIds = new Set(openPlans(buckets).map((plan) => plan.id))
  const planIntents = intents.filter((i) => openIds.has(i.bucketId))
  const walletSpend = overviewSpend({
    buckets,
    trades,
    offsets: capSpendOffsetByBucket,
    activeId: activeBucketId,
    snapshot,
  })
  const planName = (bucketId: string) =>
    buckets.find((plan) => plan.id === bucketId)?.name
  const canApprove = (bucketId: string) =>
    planSpendLooksReady({
      plan: buckets.find((plan) => plan.id === bucketId),
      trades,
      offset: capSpendOffsetByBucket[bucketId] ?? 0n,
      activeId: activeBucketId,
      snapshot,
    })
  const actionable = planIntents.filter(
    (i) =>
      (i.state === 'created' && i.route === 'suggest') ||
      (i.state === 'rejected' && i.route === 'suggest' && !isAcknowledged(i.trace)),
  )
  const inFlight = planIntents.filter(
    (i) =>
      i.state === 'submitting' ||
      i.state === 'submitted' ||
      (i.state === 'created' && i.route === 'execute'),
  )
  const settled = planIntents.filter(
    (i) =>
      i.state === 'confirmed' ||
      i.state === 'failed' ||
      (i.state === 'rejected' && i.route === 'execute') ||
      (i.state === 'rejected' && isAcknowledged(i.trace)),
  )

  const whyLink = (intent: OrderIntent) =>
    `${appPath('decisions')}?intent=${encodeURIComponent(intent.key)}`

  /** The button under a failed trade: what the error says to do next. */
  const nextStepButton = (intent: OrderIntent) => {
    const failure = intentFailure(intent)
    if (!failure) return null
    const busy = busyKey === intent.key
    if (failure.nextStep === 'renew_spend' || failure.nextStep === 'add_usdc') {
      return (
        <Button size="sm" variant="outline" onClick={() => navigate(appPath('portfolio'))}>
          {failure.next}
        </Button>
      )
    }
    if (failure.retryable && (failure.nextStep === 'retry' || failure.nextStep === 'retry_later')) {
      return (
        <Button size="sm" variant="outline" disabled={busy} onClick={() => void retryIntent(intent.key)}>
          {busy ? 'Asking…' : 'Retry'}
        </Button>
      )
    }
    return null
  }

  return (
    <div className="space-y-5 animate-fade-in" data-tour="approvals">
      {!walletSpend.authorized && (
        <Card className="border-warning/30 bg-warning-soft/30">
          <CardContent className="pt-5">
            <p className="font-mono text-[11px] uppercase tracking-wider text-fg-warning">
              Spend limit
            </p>
            <p className="mt-1 text-sm text-fg">
              Your spend is locked or expired. Open Plans to renew spend before
              approving trades.
            </p>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3">
          <CardTitle>Awaiting your OK</CardTitle>
          <Badge tone="brand">{actionable.length}</Badge>
        </CardHeader>
        <CardContent>
          {actionable.length === 0 ? (
            <PanelEmptyState
              visual="approvals"
              title="Nothing waiting on you"
              body="When research and news clear your plan’s bar, trade recommendations land here for a yes or no — nothing spends without your OK."
              steps={[
                'Keep a listen list and spend limit active',
                'Decisions shows why each stock was bought, sold or held',
                'Approvals appear here before any fill',
              ]}
              actionLabel="See decisions"
              onAction={() => navigate(appPath('decisions'))}
            />
          ) : (
            <ul className="space-y-3">
              {actionable.map((intent) => {
                const company = companyById(intent.companyId)
                const busy = busyKey === intent.key
                return (
                  <li
                    key={intent.key}
                    className="rounded-[10px] border border-border bg-surface-sunken/60 p-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-mono text-base font-medium text-fg">
                          {intent.action.toUpperCase()}{' '}
                          {company?.ticker ?? intent.companyId}
                          {intent.usdcAmount != null && (
                            <span className="text-fg-soft">
                              {' '}
                              · {formatUsdc(intent.usdcAmount)} USDC
                            </span>
                          )}
                        </p>
                        <p className="mt-1 text-sm text-fg-soft">
                          {planName(intent.bucketId)
                            ? `${planName(intent.bucketId)} · `
                            : ''}
                          {intentReason(intent)}
                        </p>
                        <p className="mt-2 text-[11px] text-fg-disabled">
                          {intentStatusDetail(intent)}
                          {' · '}
                          <button
                            type="button"
                            className="text-fg-soft underline decoration-dotted underline-offset-4 hover:text-fg"
                            onClick={() => navigate(whyLink(intent))}
                          >
                            Why this trade?
                          </button>
                        </p>
                      </div>
                      <Badge tone={intentTone(intent.state)} className="normal-case tracking-normal">
                        {intentStatusLabel(intent.state)}
                      </Badge>
                    </div>
                    <div className="mt-4 flex flex-wrap gap-2">
                      {intent.state === 'rejected' ? (
                        <>
                          <Button
                            size="sm"
                            disabled={busy}
                            onClick={() => {
                              dismissPending(intent.key)
                              toast.info('Recommendation removed', 'Dismissed')
                            }}
                          >
                            Acknowledge
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busy || !canApprove(intent.bucketId)}
                            onClick={() => void approveIntent(intent.key)}
                          >
                            {busy ? 'Settling…' : 'Override & execute'}
                          </Button>
                        </>
                      ) : (
                        <>
                          <Button
                            size="sm"
                            disabled={busy || !canApprove(intent.bucketId)}
                            onClick={() => void approveIntent(intent.key)}
                          >
                            {busy ? 'Settling…' : 'Approve & execute'}
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busy}
                            onClick={() => {
                              dismissPending(intent.key)
                              toast.info('Recommendation removed', 'Dismissed')
                            }}
                          >
                            Dismiss
                          </Button>
                        </>
                      )}
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      {inFlight.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Working</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="divide-y divide-border">
              {inFlight.map((intent) => {
                const company = companyById(intent.companyId)
                return (
                  <li
                    key={intent.key}
                    className="flex items-center justify-between gap-3 py-3"
                  >
                    <div>
                      <p className="font-mono text-sm text-fg">
                        {intent.action.toUpperCase()} {company?.ticker}
                      </p>
                      <p className="mt-0.5 text-[11px] text-fg-disabled">
                        {planName(intent.bucketId)
                          ? `${planName(intent.bucketId)} · `
                          : ''}
                        {intentStatusDetail(intent)}
                      </p>
                    </div>
                    <Badge tone="brand" className="normal-case tracking-normal">
                      {/* approved (or Autopilot) but not sent yet: it waits for the trade run */}
                      {intent.state === 'created' ? 'Queued' : intentStatusLabel(intent.state)}
                    </Badge>
                  </li>
                )
              })}
            </ul>
          </CardContent>
        </Card>
      )}

      {settled.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Recently completed</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="divide-y divide-border">
              {settled.slice(0, 6).map((intent) => {
                const company = companyById(intent.companyId)
                const failure = intentFailure(intent)
                return (
                  <li
                    key={intent.key}
                    className="flex flex-wrap items-center justify-between gap-3 py-3"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-mono text-sm text-fg">
                        {intent.action.toUpperCase()} {company?.ticker}
                      </p>
                      <p className={failure || intent.state === 'failed' ? 'mt-0.5 text-[13px] text-danger' : 'mt-0.5 text-[11px] text-fg-disabled'}>
                        {planName(intent.bucketId)
                          ? <span className="text-fg-soft">{planName(intent.bucketId)} · </span>
                          : ''}
                        {intentStatusDetail(intent)}
                      </p>
                      {intent.state === 'failed' && <FailureDetails intent={intent} />}
                    </div>
                    <div className="flex items-center gap-2">
                      {nextStepButton(intent)}
                      <Button size="sm" variant="ghost" onClick={() => navigate(whyLink(intent))}>
                        Why?
                      </Button>
                      <Badge
                        tone={intentTone(intent.state)}
                        className="normal-case tracking-normal"
                      >
                        {intentStatusLabel(intent.state)}
                      </Badge>
                    </div>
                  </li>
                )
              })}
            </ul>
          </CardContent>
        </Card>
      )}
    </div>
  )
}

/** "Details" under a failed trade: what happened on Base, step by step, then the raw error. */
function FailureDetails({ intent }: { intent: OrderIntent }) {
  const [open, setOpen] = useState(false)
  const { steps, technical } = failureDetails(intent)
  return (
    <div className="mt-1">
      <button
        type="button"
        className="text-[12px] text-fg-soft underline underline-offset-2 hover:text-fg"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {open ? 'Hide details' : 'View details'}
      </button>
      {open && (
        <div className="mt-2 space-y-2 rounded-[8px] border border-border bg-neutral-secondary-soft p-3 text-[12px]">
          <p className="font-medium text-fg">What happened</p>
          <ol className="list-decimal space-y-1 pl-4 text-fg-soft">
            {steps.map((s, n) => (
              <li key={n}>
                {s.label}
                {s.tx && (
                  <>
                    {' · '}
                    <a
                      className="text-brand underline underline-offset-2"
                      href={`https://basescan.org/tx/${s.tx}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      view on Basescan
                    </a>
                  </>
                )}
              </li>
            ))}
          </ol>
          {technical && (
            <details>
              <summary className="cursor-pointer text-fg-soft">Technical error</summary>
              <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap break-all font-mono text-[11px] text-fg-disabled">
                {technical}
              </pre>
            </details>
          )}
        </div>
      )}
    </div>
  )
}
