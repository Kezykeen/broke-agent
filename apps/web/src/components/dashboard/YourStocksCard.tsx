import { useNavigate } from 'react-router-dom'
import { Badge } from '../ui/Badge'
import { Button } from '../ui/Button'
import { Card, CardContent, CardHeader, CardTitle } from '../ui/Card'
import { Skeleton } from '../ui/Skeleton'
import { useBook } from '../../providers/BookProvider'
import { companyById } from '../../data/companies'
import { appPath, planPath } from '../../data/dashboardNav'
import { formatDollars, formatGain, formatShares, gainTone, holdingsFrom } from '../../functions/holdings'

/** "Your stocks" on Portfolio: what the user owns now, what it cost, and the gain or loss. */
export function YourStocksCard() {
  const navigate = useNavigate()
  const { buckets, quotes, trades, bookHydrating, marketStatus } = useBook()
  const { rows, total, unpriced, paidTotal, gainTotal, gainPct } = holdingsFrom(buckets, quotes, trades)
  const pricesLoading = marketStatus === 'loading'

  return (
    <Card data-tour="holdings">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
        <div>
          <CardTitle>Your stocks</CardTitle>
          <p className="mt-1 text-sm text-fg-soft">
            Stock tokens the agent bought for you. They sit in your own wallet.
          </p>
        </div>
        {rows.length > 0 && (
          <div className="text-right">
            <p className="font-mono text-[10px] uppercase tracking-wider text-fg-soft">Total value</p>
            <p className="text-xl font-semibold text-fg">
              {pricesLoading ? <Skeleton className="ml-auto h-6 w-20" /> : formatDollars(total)}
            </p>
            {!pricesLoading && paidTotal > 0 && (
              <p className="mt-0.5 font-mono text-[12px]">
                <span className={gainTone(gainTotal)}>{formatGain(gainTotal, gainPct)}</span>
                <span className="text-fg-soft"> since you bought</span>
              </p>
            )}
          </div>
        )}
      </CardHeader>
      <CardContent>
        {bookHydrating ? (
          <div className="space-y-2">
            {Array.from({ length: 2 }).map((_, i) => <Skeleton key={i} className="h-10 w-full" />)}
          </div>
        ) : rows.length === 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-dashed border-border px-4 py-5">
            <p className="text-sm text-fg-soft">
              You don't own any stocks yet. When a trade completes, the shares show up here.
            </p>
            <Button size="sm" variant="outline" onClick={() => navigate(appPath('approvals'))}>
              Open Approvals
            </Button>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm sm:min-w-[640px]">
                <thead>
                  <tr className="font-mono text-[10px] uppercase tracking-wider text-fg-soft">
                    <th className="pb-2 pr-3 font-normal">Stock</th>
                    <th className="pb-2 pr-3 text-right font-normal">Shares</th>
                    <th className="hidden pb-2 pr-3 text-right font-normal sm:table-cell">Price</th>
                    <th className="pb-2 pr-3 text-right font-normal">Value</th>
                    <th className="hidden pb-2 pr-3 text-right font-normal sm:table-cell">Paid</th>
                    <th className="pb-2 pr-3 text-right font-normal">Gain/Loss</th>
                    <th className="hidden pb-2 font-normal md:table-cell">Plan</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => {
                    const company = companyById(r.companyId)
                    return (
                      <tr key={r.companyId} className="border-t border-border">
                        <td className="py-2.5 pr-3">
                          <span className="font-mono font-medium text-fg">{company?.ticker ?? r.companyId.toUpperCase()}</span>
                          {company && <span className="ml-2 hidden text-[12px] text-fg-soft sm:inline">{company.name}</span>}
                          <span className="mt-0.5 block text-[11px] text-fg-disabled md:hidden">
                            {r.plans.map((p) => p.name + (p.closed ? ' (closed)' : '')).join(', ')}
                          </span>
                        </td>
                        <td className="py-2.5 pr-3 text-right font-mono text-fg">{formatShares(r.shares)}</td>
                        <td className="hidden py-2.5 pr-3 text-right font-mono text-fg-soft sm:table-cell">
                          {pricesLoading ? '…' : r.price != null && r.price > 0 ? formatDollars(r.price) : 'No price'}
                        </td>
                        <td className="py-2.5 pr-3 text-right font-mono text-fg">
                          {pricesLoading ? '…' : r.price != null && r.price > 0 ? formatDollars(r.value) : '—'}
                        </td>
                        <td className="hidden py-2.5 pr-3 text-right font-mono text-fg-soft sm:table-cell">
                          {r.paid != null ? formatDollars(r.paid) : '—'}
                        </td>
                        <td className="py-2.5 pr-3 text-right font-mono">
                          {pricesLoading ? (
                            '…'
                          ) : r.gain != null ? (
                            <span className={gainTone(r.gain)}>
                              <span className="sm:hidden">{formatGain(r.gain, null)}</span>
                              <span className="hidden sm:inline">{formatGain(r.gain, r.gainPct)}</span>
                              <span className="block text-[11px] sm:hidden">
                                {r.gainPct != null ? `${r.gainPct >= 0 ? '+' : '−'}${Math.abs(r.gainPct).toFixed(1)}%` : ''}
                              </span>
                            </span>
                          ) : (
                            <span className="text-fg-disabled">—</span>
                          )}
                        </td>
                        <td className="hidden py-2.5 md:table-cell">
                          <span className="flex flex-wrap gap-1">
                            {r.plans.map((p) => (
                              <button
                                key={p.id}
                                type="button"
                                onClick={() => navigate(planPath(p.id))}
                                className="text-[12px] text-fg-soft underline decoration-dotted underline-offset-4 hover:text-fg"
                              >
                                {p.name}
                                {p.closed && <Badge tone="neutral" className="ml-1 px-1 py-0 normal-case tracking-normal">closed</Badge>}
                              </button>
                            ))}
                          </span>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            {!pricesLoading && unpriced.length > 0 && (
              <p className="mt-3 text-[12px] text-fg-soft">
                No live price for {unpriced.map((id) => companyById(id)?.ticker ?? id.toUpperCase()).join(', ')}, so
                it isn't counted in the total. Add it to your Preferences list to get its price.
              </p>
            )}
            {!pricesLoading && rows.some((r) => r.paid == null) && (
              <p className="mt-2 text-[12px] text-fg-soft">
                "—" under Gain/Loss means there's no completed buy on record for that stock, so we can't tell what it cost.
              </p>
            )}
            <p className="mt-2 text-[11px] text-fg-disabled">
              Paid is the average price of your completed buys. Selling some shares takes its share of the cost with it.
            </p>
          </>
        )}
      </CardContent>
    </Card>
  )
}
