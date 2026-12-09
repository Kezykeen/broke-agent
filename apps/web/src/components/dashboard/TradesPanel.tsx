import { Badge } from '../ui/Badge'
import { Card, CardContent, CardHeader, CardTitle } from '../ui/Card'
import { useBook } from '../../providers/BookProvider'
import { companyById } from '../../data/companies'
import { formatUsdc } from '../../functions/formatMicroUsdc'

export function TradesPanel() {
  const { trades, intents } = useBook()

  return (
    <div className="space-y-5 animate-fade-in">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3">
          <div>
            <CardTitle>Completed trades</CardTitle>
            <p className="mt-1 text-sm text-fg-soft">
              Trades that stayed inside your spend limit.
            </p>
          </div>
          <Badge tone="neutral">{trades.length}</Badge>
        </CardHeader>
        <CardContent>
          {trades.length === 0 ? (
            <p className="text-sm text-fg-soft">
              No trades yet. Approve a recommendation in Approvals to place one.
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {trades.map((trade) => {
                const company = companyById(trade.companyId)
                const intent = intents.find((i) => i.key === trade.intentKey)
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
                          {formatUsdc(trade.amountOut, 4)} shares · @ {trade.price}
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
