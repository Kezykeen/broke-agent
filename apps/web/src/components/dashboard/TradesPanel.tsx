import { useNavigate } from 'react-router-dom'
import { Badge } from '../ui/Badge'
import { Card, CardContent, CardHeader, CardTitle } from '../ui/Card'
import { PanelEmptyState } from '../shared/PanelEmptyState'
import { useBook } from '../../providers/BookProvider'
import { companyById } from '../../data/companies'
import { appPath } from '../../data/dashboardNav'
import { formatUsdc } from '../../functions/formatMicroUsdc'
import { YourStocksCard } from './YourStocksCard'

export function TradesPanel() {
  const navigate = useNavigate()
  const { bucket, trades, intents } = useBook()
  const planIntents = intents.filter((i) => i.bucketId === bucket.id)
  const planTrades = trades.filter((t) => t.bucketId === bucket.id)
  const pending = planIntents.filter(
    (i) => i.state === 'created' && i.route === 'suggest',
  ).length

  return (
    <div className="space-y-5 animate-fade-in">
      <YourStocksCard />
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3">
          <div>
            <CardTitle>Completed trades</CardTitle>
            <p className="mt-1 text-sm text-fg-soft">
              Trades that stayed inside your spend limit.
            </p>
          </div>
          <Badge tone="neutral">{planTrades.length}</Badge>
        </CardHeader>
        <CardContent>
          {planTrades.length === 0 ? (
            <PanelEmptyState
              visual="trades"
              title="No trades completed yet"
              body="Filled orders show up here with size and price. Approve a recommendation first — every trade stays inside your spend limit."
              steps={
                pending > 0
                  ? [
                      `You have ${pending} open approval${pending === 1 ? '' : 's'} waiting`,
                      'Open Approvals and confirm what looks right',
                      'Completed fills will land on this list',
                    ]
                  : [
                      'Research and news feed suggestions into Approvals',
                      'Confirm a trade when you’re ready',
                      'Settled fills appear here with Base receipt details',
                    ]
              }
              actionLabel={pending > 0 ? 'Review Approvals' : 'See decisions'}
              onAction={() =>
                navigate(appPath(pending > 0 ? 'approvals' : 'decisions'))
              }
            />
          ) : (
            <ul className="divide-y divide-border">
              {planTrades.map((trade) => {
                const company = companyById(trade.companyId)
                const intent = planIntents.find((i) => i.key === trade.intentKey)
                return (
                  <li key={trade.id} className="py-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="font-mono text-base font-medium text-fg">
                          {intent?.action.toUpperCase() ?? 'TRADE'}{' '}
                          {company?.ticker ?? trade.companyId}
                        </p>
                        <p className="mt-1 font-mono text-[11px] text-fg-disabled">
                          {formatUsdc(trade.amountIn)} USDC ·{' '}
                          {formatUsdc(trade.amountOut, 4)} shares · @{' '}
                          {trade.price}
                        </p>
                      </div>
                      <Badge tone="success">Completed</Badge>
                    </div>
                    <p className="mt-3 text-[11px] text-fg-soft">
                      {trade.txHash.startsWith('book_')
                        ? 'Recorded in your book'
                        : 'Completed on Base'}
                    </p>
                  </li>
                )
              })}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
