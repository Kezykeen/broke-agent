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
            <CardTitle>Settled trades</CardTitle>
            <p className="mt-1 text-sm text-fg-soft">
              Book fills after spend-permission checks. txHash{' '}
              <span className="font-mono">book_*</span> means the tokenized stock
              router is not deployed yet — never a fake 0x hash.
            </p>
          </div>
          <Badge tone="neutral">{trades.length}</Badge>
        </CardHeader>
        <CardContent>
          {trades.length === 0 ? (
            <p className="text-sm text-fg-soft">
              No fills yet. Approve a suggest intent on Approvals to settle one.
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
                          {formatUsdc(trade.amountIn)} USDC · {formatUsdc(trade.amountOut, 4)}{' '}
                          sh · @ {trade.price} · gas{' '}
                          {trade.fees.gasSponsored ? 'sponsored' : 'paid'} · slip{' '}
                          {trade.fees.slippageBps} bps
                        </p>
                      </div>
                      <Badge tone="success">Settled</Badge>
                    </div>
                    <dl className="mt-3 grid gap-2 font-mono text-[11px] text-fg-soft sm:grid-cols-2">
                      <div>
                        <dt className="text-fg-disabled">txHash</dt>
                        <dd className="mt-0.5 truncate text-fg">{trade.txHash}</dd>
                      </div>
                      <div>
                        <dt className="text-fg-disabled">userOpHash</dt>
                        <dd className="mt-0.5 truncate text-fg">{trade.userOpHash}</dd>
                      </div>
                    </dl>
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
