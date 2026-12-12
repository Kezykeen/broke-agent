import type { LiveQuote } from '@broke-agent/marketdata'
import { Badge } from '../ui/Badge'
import { Card, CardContent } from '../ui/Card'
import { useBook } from '../../providers/BookProvider'
import { plansWatching } from '../../functions/overviewPlans'
import { formatMarketState } from '../../functions/formatMarketState'
import { cn } from '../../lib/cn'

function planLabel(plans: string[]) {
  if (plans.length <= 2) return plans.join(' · ')
  return `${plans[0]} · ${plans[1]} +${plans.length - 2}`
}

/** Repeat the quote set so one marquee half stays wider than the row. */
function loopQuotes(quotes: readonly LiveQuote[]) {
  if (quotes.length === 0) return []
  const out: LiveQuote[] = []
  while (out.length < Math.max(8, quotes.length)) out.push(...quotes)
  return out
}

function QuoteCard({
  quote,
  plans,
  showPlans,
}: {
  quote: LiveQuote
  plans: string[]
  showPlans: boolean
}) {
  return (
    <Card className="w-[calc((100cqw-1.25rem)/2)] shrink-0 sm:w-[calc((100cqw-3.75rem)/4)]">
      <CardContent className="pt-4 pb-4">
        <div className="flex items-center justify-between gap-1.5">
          <p className="truncate font-mono text-sm font-medium text-fg">{quote.symbol}</p>
          <Badge
            tone={quote.changePct >= 0 ? 'success' : 'danger'}
            className="shrink-0 normal-case tracking-normal"
          >
            {quote.changePct >= 0 ? '+' : ''}
            {quote.changePct.toFixed(1)}%
          </Badge>
        </div>
        <p className="mt-1 font-mono text-lg font-semibold tabular-nums sm:text-xl">
          ${quote.price.toFixed(2)}
        </p>
        <p className="mt-0.5 truncate font-mono text-[10px] text-fg-disabled">
          {formatMarketState(quote.marketState)}
        </p>
        {showPlans ? (
          <p
            className={cn(
              'mt-2 truncate text-[11px]',
              plans.length ? 'text-fg-soft' : 'text-fg-disabled',
            )}
            title={plans.join(', ')}
          >
            {plans.length ? planLabel(plans) : 'No plan'}
          </p>
        ) : null}
      </CardContent>
    </Card>
  )
}

/** Continuously moving slideshow of every live quote on the wallet's plans. */
export function OverviewQuoteStrip({ quotes }: { quotes: readonly LiveQuote[] }) {
  const { buckets } = useBook()
  const membership = quotes.map((quote) => plansWatching(buckets, quote.companyId))
  const membershipDiffers = new Set(membership.map((plans) => plans.join('\u0001'))).size > 1
  const plansById = new Map(quotes.map((quote, index) => [quote.companyId, membership[index] ?? []]))
  const loop = loopQuotes(quotes)
  const duration = Math.max(22, loop.length * 4.5)

  return (
    <section
      aria-label="Live prices"
      className="group/quotes relative overflow-hidden [container-type:inline-size] motion-reduce:overflow-x-auto"
    >
      <div
        className="marquee-track flex w-max animate-[marquee_32s_linear_infinite] will-change-transform group-hover/quotes:[animation-play-state:paused] group-focus-within/quotes:[animation-play-state:paused] motion-reduce:animate-none"
        style={{ animationDuration: `${duration}s` }}
      >
        {[0, 1].map((copy) => (
          <div key={copy} className="flex shrink-0 gap-5 pr-5" aria-hidden={copy === 1}>
            {loop.map((quote, index) => (
              <QuoteCard
                key={`${copy}-${quote.symbol}-${index}`}
                quote={quote}
                plans={plansById.get(quote.companyId) ?? []}
                showPlans={membershipDiffers}
              />
            ))}
          </div>
        ))}
      </div>
    </section>
  )
}
