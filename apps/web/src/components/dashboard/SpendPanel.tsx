import { Badge } from '../ui/Badge'
import { Button } from '../ui/Button'
import { Card, CardContent, CardHeader, CardTitle } from '../ui/Card'
import { useBook } from '../../providers/BookProvider'
import { formatUsdc } from '../../functions/formatMicroUsdc'
import { useX402Status } from '../../hooks/useX402Status'

const SPENDS = [
  {
    kind: 'quote' as const,
    title: 'Yahoo quote',
    detail: 'POST /api/x402/pay → live market quote',
    price: '0.02',
    live: true,
  },
  {
    kind: 'cast' as const,
    title: 'Neynar cast',
    detail: 'Alex’s lane — pending collector',
    price: '0.01',
    live: false,
  },
  {
    kind: 'filing' as const,
    title: 'SEC EDGAR filing',
    detail: 'POST /api/x402/pay → live filing',
    price: '0.05',
    live: true,
  },
  {
    kind: 'metrics' as const,
    title: 'Yahoo metrics',
    detail: 'POST /api/x402/pay → live metrics',
    price: '0.08',
    live: true,
  },
]

export function SpendPanel() {
  const {
    budget,
    receipts,
    runDataSpend,
    topUpBudget,
    busyKey,
    lastSpendPayload,
    marketStatus,
    x402SettlementLast,
  } = useBook()
  const x402Status = useX402Status()

  const pct =
    budget.total > 0n
      ? Math.min(100, Number((budget.spent * 1000n) / budget.total) / 10)
      : 0

  const facilitator = x402Status.data?.facilitator ?? 'unavailable'
  const settlementHint =
    x402SettlementLast ??
    (facilitator === 'cdp' ? 'cdp' : 'offchain-budget')

  return (
    <div className="space-y-5 animate-fade-in">
      <Card>
        <CardHeader className="flex flex-row items-start justify-between gap-3">
          <div>
            <CardTitle>Data budget</CardTitle>
            <p className="mt-1 text-sm text-fg-soft">
              I9 — react-query paidFetch via /api/x402/pay, then live Yahoo/SEC.
            </p>
          </div>
          <div className="flex flex-col items-end gap-1">
            <Badge tone={marketStatus === 'live' ? 'success' : 'chain'}>
              {marketStatus === 'live' ? 'feed live' : 'x402 · budget'}
            </Badge>
            <Badge
              tone={facilitator === 'cdp' ? 'success' : 'warning'}
              className="normal-case tracking-normal"
            >
              {facilitator === 'cdp' ? 'CDP ready' : 'budget settlement'}
            </Badge>
          </div>
        </CardHeader>
        <CardContent>
          <p className="mb-4 font-mono text-[11px] text-fg-disabled">
            {x402Status.data?.message ??
              (x402Status.isLoading ? 'Checking facilitator…' : 'Status unavailable')}
          </p>
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="font-mono text-[11px] uppercase tracking-wider text-fg-soft">
                Remaining
              </p>
              <p className="mt-1 font-mono text-3xl font-semibold tracking-tight">
                {formatUsdc(budget.remaining)}{' '}
                <span className="text-lg text-fg-soft">USDC</span>
              </p>
              <p className="mt-1 font-mono text-xs text-fg-disabled">
                Spent {formatUsdc(budget.spent)} / {formatUsdc(budget.total)}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={() => topUpBudget(10)}>
                +10 USDC
              </Button>
              <Button size="sm" variant="secondary" onClick={() => topUpBudget(25)}>
                +25 USDC
              </Button>
            </div>
          </div>
          <div className="mt-5 h-2 overflow-hidden rounded-full bg-neutral-tertiary">
            <div
              className="h-full rounded-full bg-brand transition-[width] duration-500"
              style={{ width: `${pct}%` }}
            />
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-3 sm:grid-cols-2">
        {SPENDS.map((item) => {
          const key = `spend:${item.kind}`
          const busy = busyKey === key
          return (
            <Card key={item.kind} interactive>
              <CardContent className="flex h-full flex-col pt-5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-medium text-fg">{item.title}</p>
                    <p className="mt-1 text-sm text-fg-soft">{item.detail}</p>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <Badge tone="neutral" className="normal-case tracking-normal">
                      {item.price} USDC
                    </Badge>
                    <Badge
                      tone={item.live ? 'success' : 'warning'}
                      className="normal-case tracking-normal"
                    >
                      {item.live ? 'live API' : 'pending'}
                    </Badge>
                  </div>
                </div>
                <div className="mt-auto pt-4">
                  <Button
                    size="sm"
                    disabled={busy || budget.remaining <= 0n}
                    onClick={() => void runDataSpend(item.kind)}
                  >
                    {busy ? 'Charging…' : 'paidFetch'}
                  </Button>
                </div>
              </CardContent>
            </Card>
          )
        })}
      </div>

      {lastSpendPayload != null && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-3">
            <CardTitle>Last live payload</CardTitle>
            <Badge tone="neutral" className="normal-case tracking-normal">
              {settlementHint}
            </Badge>
          </CardHeader>
          <CardContent>
            <pre className="max-h-64 overflow-auto rounded-[8px] border border-border bg-surface-sunken p-3 font-mono text-[11px] text-fg-soft">
              {JSON.stringify(lastSpendPayload, null, 2)}
            </pre>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3">
          <CardTitle>Receipts</CardTitle>
          <Badge tone="neutral">{receipts.length}</Badge>
        </CardHeader>
        <CardContent>
          {receipts.length === 0 ? (
            <p className="text-sm text-fg-soft">
              No x402 charges yet. Run paidFetch — budget deducts after /api/x402/pay
              returns a labeled settlement + live payload.
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {receipts.slice(0, 12).map((r) => (
                <li
                  key={r.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3"
                >
                  <div className="min-w-0">
                    <p className="truncate font-mono text-sm text-fg">{r.url}</p>
                    <p className="mt-0.5 font-mono text-[11px] text-fg-disabled">
                      {r.purpose} · {r.txHash.startsWith('budget_') ? 'offchain-budget' : 'settled'} ·{' '}
                      {r.id}
                    </p>
                  </div>
                  <p className="font-mono text-sm text-brand">
                    −{formatUsdc(r.amount, 3)} USDC
                  </p>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
