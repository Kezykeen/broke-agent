import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ExternalLink } from 'lucide-react'
import { Badge } from '../ui/Badge'
import { Button } from '../ui/Button'
import { Card, CardContent, CardHeader, CardTitle } from '../ui/Card'
import { Skeleton } from '../ui/Skeleton'
import { PanelEmptyState } from '../shared/PanelEmptyState'
import { useBook } from '../../providers/BookProvider'
import { useWalletConfig } from '../../hooks/useWalletConfig'
import { companyById } from '../../data/companies'
import { appPath, planPath } from '../../data/dashboardNav'
import { formatUsdc } from '../../functions/formatMicroUsdc'
import { formatDollars, formatShares } from '../../functions/holdings'
import { tradeHistory, type HistoryRow } from '../../functions/tradeHistory'
import { cn } from '../../lib/cn'

const FILTERS = [
  { id: 'all', label: 'All', match: () => true },
  { id: 'bought', label: 'Bought', match: (r: HistoryRow) => r.action === 'buy' && r.status === 'success' },
  { id: 'sold', label: 'Sold', match: (r: HistoryRow) => r.action === 'sell' && r.status === 'success' },
  { id: 'pending', label: 'In progress', match: (r: HistoryRow) => r.status === 'pending' },
  { id: 'failed', label: 'Unsuccessful', match: (r: HistoryRow) => r.status === 'failed' },
] as const
type FilterId = (typeof FILTERS)[number]['id']

const STATUS = {
  success: { label: 'Successful', tone: 'success' },
  failed: { label: 'Unsuccessful', tone: 'danger' },
  pending: { label: 'In progress', tone: 'warning' },
} as const

/** Trades tab: every buy and sell the user went ahead with, completed or not. */
export function TradeHistoryCard() {
  const navigate = useNavigate()
  const { intents, trades, buckets, bookHydrating, retryIntent, busyKey } = useBook()
  const network = useWalletConfig().data?.network
  const explorer = network === 'base-sepolia' ? 'https://sepolia.basescan.org' : 'https://basescan.org'
  const [filter, setFilter] = useState<FilterId>('all')
  const rows = tradeHistory(intents, trades, buckets)
  const shown = rows.filter(FILTERS.find((f) => f.id === filter)!.match)

  return (
    <Card data-tour="trade-history">
      <CardHeader className="space-y-3">
        <div>
          <CardTitle>Trade history</CardTitle>
          <p className="mt-1 text-sm text-fg-soft">Every buy and sell you went ahead with, and how it went.</p>
        </div>
        <div role="tablist" aria-label="Filter trades" className="flex flex-wrap gap-1.5">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              role="tab"
              aria-selected={filter === f.id}
              onClick={() => setFilter(f.id)}
              className={cn(
                'rounded-full border px-3 py-1 text-[13px] transition-colors',
                filter === f.id ? 'border-brand/40 bg-brand-soft text-brand' : 'border-border text-fg-soft hover:text-fg',
              )}
            >
              {f.label} <span className="font-mono text-[11px] opacity-70">{rows.filter(f.match).length}</span>
            </button>
          ))}
        </div>
      </CardHeader>
      <CardContent>
        {bookHydrating ? (
          <div className="space-y-2">
            {Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-12 w-full" />)}
          </div>
        ) : shown.length === 0 ? (
          <PanelEmptyState
            visual="trades"
            title={rows.length ? 'Nothing in this filter' : 'No trades yet'}
            body={
              rows.length
                ? 'No trades match this filter. Try another one to see the rest.'
                : 'Approve a suggestion and it shows up here, whether it works or not.'
            }
            actionLabel={rows.length ? undefined : 'Open Approvals'}
            onAction={rows.length ? undefined : () => navigate(appPath('approvals'))}
          />
        ) : (
          <ul className="divide-y divide-border">
            {shown.map((r) => {
              const company = companyById(r.companyId)
              const ticker = company?.ticker ?? r.companyId.toUpperCase()
              const status = STATUS[r.status]
              const busy = busyKey === r.intentKey
              const f = r.failure
              return (
                <li key={r.key} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-start sm:justify-between sm:gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-fg">
                      <span className={cn('mr-2 font-mono text-[11px] uppercase', r.action === 'buy' ? 'text-fg-success' : 'text-fg-danger')}>
                        {r.status === 'success' ? (r.action === 'buy' ? 'Bought' : 'Sold') : r.action === 'buy' ? 'Buy' : 'Sell'}
                      </span>
                      <span className="font-mono font-medium">{ticker}</span>
                      {company && <span className="ml-2 text-[12px] text-fg-soft">{company.name}</span>}
                    </p>
                    <p className="mt-0.5 font-mono text-[11px] text-fg-disabled">
                      {r.planName}
                      {r.usdc != null && r.action === 'buy' && ` · ${formatUsdc(r.usdc)} USDC`}
                      {r.status === 'success' && r.shares != null && ` · ${formatShares(Number(r.shares) / 1e6)} shares`}
                      {r.status === 'success' && r.price != null && r.price > 0 && ` · at ${formatDollars(r.price)}`}
                    </p>
                    {f && <p className="mt-1 text-[13px] text-fg-soft">{f.message}</p>}
                    {r.status === 'failed' && !f && <p className="mt-1 text-[13px] text-fg-soft">The trade didn't go through.</p>}
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    {r.txHash && (
                      <a
                        href={`${explorer}/tx/${r.txHash}`}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="inline-flex items-center gap-1 text-[12px] text-fg-soft underline decoration-dotted underline-offset-4 hover:text-fg"
                      >
                        Basescan <ExternalLink className="size-3" aria-hidden />
                      </a>
                    )}
                    {f && r.intentKey && f.retryable && (f.nextStep === 'retry' || f.nextStep === 'retry_later') && (
                      <Button size="sm" variant="outline" disabled={busy} onClick={() => void retryIntent(r.intentKey!)}>
                        {busy ? 'Asking…' : 'Retry'}
                      </Button>
                    )}
                    {f && (f.nextStep === 'renew_spend' || f.nextStep === 'add_usdc') && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          navigate(f.nextStep === 'renew_spend' ? planPath(r.planId) : appPath('portfolio'))
                        }
                      >
                        {f.next}
                      </Button>
                    )}
                    {r.intentKey && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => navigate(`${appPath('decisions')}?intent=${encodeURIComponent(r.intentKey!)}`)}
                      >
                        Why?
                      </Button>
                    )}
                    <Badge tone={status.tone} className="normal-case tracking-normal">{status.label}</Badge>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}
