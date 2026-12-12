import { Badge } from '../ui/Badge'
import { Card, CardContent, CardHeader, CardTitle } from '../ui/Card'
import { PanelEmptyState } from '../shared/PanelEmptyState'
import { companyById } from '../../data/companies'
import { formatUsdc } from '../../functions/formatMicroUsdc'
import { useBook } from '../../providers/BookProvider'

export function PlanTradeHistory({ planId }: { planId: string }) {
  const { trades, intents } = useBook()
  const planTrades = trades.filter((trade) => trade.bucketId === planId)
  const planIntents = intents.filter((intent) => intent.bucketId === planId)

  return (
    <Card elevated>
      <CardHeader className="flex flex-row items-start justify-between gap-3 pb-3">
        <div>
          <CardTitle>Trade history</CardTitle>
          <p className="mt-0.5 text-sm text-fg-soft">
            Fills that belong to this plan.
          </p>
        </div>
        <Badge tone="neutral" className="normal-case tracking-normal">
          {planTrades.length}
        </Badge>
      </CardHeader>
      <CardContent>
        {planTrades.length === 0 ? (
          <PanelEmptyState
            visual="trades"
            title="No trades on this plan yet"
            body="Approved buys and sells for this plan will show up here."
          />
        ) : (
          <ul className="divide-y divide-border">
            {planTrades.map((trade) => {
              const company = companyById(trade.companyId)
              const intent = planIntents.find((item) => item.key === trade.intentKey)
              const side =
                trade.userAction === 'sell' || intent?.action === 'sell'
                  ? 'SELL'
                  : (intent?.action.toUpperCase() ?? 'BUY')
              return (
                <li
                  key={trade.id}
                  className="flex flex-wrap items-start justify-between gap-3 py-3 first:pt-0"
                >
                  <div className="min-w-0">
                    <p className="font-mono text-sm font-medium text-fg">
                      {side} {company?.ticker ?? trade.companyId}
                    </p>
                    <p className="mt-1 font-mono text-[11px] text-fg-disabled">
                      {formatUsdc(trade.amountIn)} USDC ·{' '}
                      {formatUsdc(trade.amountOut, 4)} shares · @ {trade.price}
                    </p>
                    <p className="mt-1 text-[11px] text-fg-soft">
                      {trade.txHash.startsWith('book_')
                        ? 'Recorded in your book'
                        : 'Completed on Base'}
                    </p>
                  </div>
                  <Badge tone="success" className="normal-case tracking-normal">
                    Completed
                  </Badge>
                </li>
              )
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}
