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
  intentReason,
  intentStatusDetail,
  intentStatusLabel,
} from '../../functions/intentCopy'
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

  return (
    <div className="space-y-5 animate-fade-in">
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
                'Watch Ideas for scores that clear your gate',
                'Approvals appear here before any fill',
              ]}
              actionLabel="Open Ideas"
              onAction={() => navigate(appPath('signals'))}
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
                    <Badge
                      tone={intentTone(intent.state)}
                      className="normal-case tracking-normal"
                    >
                      {intentStatusLabel(intent.state)}
                    </Badge>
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
