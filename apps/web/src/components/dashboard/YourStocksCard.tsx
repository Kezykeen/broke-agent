import { useNavigate } from 'react-router-dom'
import { Badge } from '../ui/Badge'
import { Skeleton } from '../ui/Skeleton'
import { PortfolioHoldingsEmpty } from './PortfolioHoldingsEmpty'
import { useBook } from '../../providers/BookProvider'
import { companyById } from '../../data/companies'
import { appPath, planPath } from '../../data/dashboardNav'
import {
  formatDollars,
  formatGain,
  formatShares,
  gainTone,
  holdingsFrom,
} from '../../functions/holdings'
import { cn } from '../../lib/cn'

/** Stocks in the wallet, with value, cost, and the plans that hold them. */
export function YourStocksCard() {
  const navigate = useNavigate()
  const { buckets, quotes, trades, bookHydrating, marketStatus } = useBook()
  const { rows, total, unpriced } = holdingsFrom(buckets, quotes, trades)
  const pricesLoading = marketStatus === 'loading'

  return (
    <section
      data-tour="holdings"
      aria-labelledby="portfolio-holdings"
      className="rounded-[16px] border border-border bg-surface px-4 py-4 sm:px-5 sm:py-5"
    >
      <div className="mb-4 flex items-end justify-between gap-3">
        <div>
          <h2 id="portfolio-holdings" className="text-base font-semibold tracking-tight text-fg">
            Holdings
          </h2>
          <p className="mt-0.5 text-sm text-fg-soft">
            {rows.length === 0
              ? 'Stock tokens bought for you'
              : `${rows.length} stock${rows.length === 1 ? '' : 's'} across your plans`}
          </p>
        </div>
        {rows.length > 0 ? (
          <p className="font-mono text-xs text-fg-soft">
            {pricesLoading ? 'Pricing…' : formatDollars(total)}
          </p>
        ) : null}
      </div>

      {bookHydrating ? (
        <div className="space-y-2">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-16 w-full rounded-[12px]" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <PortfolioHoldingsEmpty onOpenApprovals={() => navigate(appPath('approvals'))} />
      ) : (
        <ul className="space-y-2">
          {rows.map((row) => {
            const company = companyById(row.companyId)
            const ticker = company?.ticker ?? row.companyId.toUpperCase()
            const priced = row.price != null && row.price > 0
            const share = total > 0 && priced ? Math.max(2, (row.value / total) * 100) : 0
            return (
              <li
                key={row.companyId}
                className="rounded-[12px] border border-border/80 bg-surface-sunken/35 px-3.5 py-3 sm:px-4"
              >
                <div className="flex items-start gap-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-[10px] border border-border bg-surface font-mono text-[11px] font-medium text-fg">
                    {ticker.slice(0, 4)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-fg">
                          {company?.name ?? ticker}
                        </p>
                        <p className="mt-0.5 font-mono text-[11px] text-fg-soft">
                          {ticker} · {formatShares(row.shares)} shares
                          {priced ? ` · ${formatDollars(row.price!)}` : ''}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="font-mono text-sm font-semibold tabular-nums text-fg">
                          {pricesLoading ? '…' : priced ? formatDollars(row.value) : '—'}
                        </p>
                        <p className={cn('mt-0.5 font-mono text-[11px]', row.gain != null ? gainTone(row.gain) : 'text-fg-disabled')}>
                          {pricesLoading
                            ? '…'
                            : row.gain != null
                              ? formatGain(row.gain, row.gainPct)
                              : 'Cost unknown'}
                        </p>
                      </div>
                    </div>
                    <div className="mt-2.5 h-1 overflow-hidden rounded-full bg-border">
                      <span
                        className="block h-full rounded-full bg-brand/80"
                        style={{ width: `${share}%` }}
                      />
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="font-mono text-[11px] text-fg-disabled">
                        {row.paid != null ? `Paid ${formatDollars(row.paid)}` : 'No buy on record'}
                        {total > 0 && priced ? ` · ${((row.value / total) * 100).toFixed(0)}%` : ''}
                      </span>
                      {row.plans.map((plan) => (
                        <button
                          key={plan.id}
                          type="button"
                          onClick={() => navigate(planPath(plan.id))}
                          className="text-[12px] text-fg-soft underline decoration-dotted underline-offset-4 hover:text-fg"
                        >
                          {plan.name}
                          {plan.closed ? (
                            <Badge tone="neutral" className="ml-1 px-1 py-0 normal-case tracking-normal">
                              closed
                            </Badge>
                          ) : null}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </li>
            )
          })}
        </ul>
      )}

      {!pricesLoading && unpriced.length > 0 ? (
        <p className="mt-3 text-xs text-fg-soft">
          No live price for {unpriced.map((id) => companyById(id)?.ticker ?? id.toUpperCase()).join(', ')}, so
          {unpriced.length === 1 ? ' it is' : ' they are'} left out of the total.
        </p>
      ) : null}
    </section>
  )
}
