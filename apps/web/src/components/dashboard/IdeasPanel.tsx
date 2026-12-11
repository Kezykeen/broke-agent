import { Badge } from '../ui/Badge'
import { Card, CardContent, CardHeader, CardTitle } from '../ui/Card'
import { Skeleton } from '../ui/Skeleton'
import { PanelEmptyState } from '../shared/PanelEmptyState'
import { useBook } from '../../providers/BookProvider'
import { companyById } from '../../data/companies'
import { formatScorePct, scoreBarTone } from '../../functions/formatScorePct'
import { intentStatusLabel } from '../../functions/intentCopy'
import { useDecisionScores } from '../../hooks/useDecisionScores'
import { cn } from '../../lib/cn'

export function IdeasPanel() {
  const {
    bucket,
    scores: bookScores,
    intents,
    quotes,
    marketStatus,
    userId,
    bookHydrating,
    authHeaders,
  } = useBook()

  const live = useDecisionScores(
    userId,
    authHeaders,
    Boolean(userId && userId !== 'anon' && !bookHydrating),
  )

  const rawScores =
    live.data?.scores && live.data.scores.length > 0
      ? live.data.scores
      : bookScores
  const scores = rawScores.filter(
    (s) => !s.bucketId || s.bucketId === bucket.id,
  )
  const planIntents = intents.filter((i) => i.bucketId === bucket.id)

  return (
    <div className="space-y-5 animate-fade-in">
      <Card>
        <CardHeader className="flex flex-row items-start justify-between gap-3">
          <div>
            <CardTitle>Scored ideas</CardTitle>
            <p className="mt-1 text-sm text-fg-soft">
              Combined research and news from{' '}
              <span className="font-mono text-[11px]">decisions.run</span>. Live
              prices show when the market feed is up.
            </p>
          </div>
          <button
            type="button"
            className="font-mono text-[11px] uppercase tracking-wider text-fg-soft transition-colors hover:text-fg"
            onClick={() => void live.refetch()}
            disabled={live.isFetching}
          >
            {live.isFetching ? 'Refreshing…' : 'Refresh'}
          </button>
        </CardHeader>
        <CardContent>
          {bookHydrating || live.isLoading ? (
            <div className="space-y-3">
              {Array.from({ length: 3 }).map((_, i) => (
                <Skeleton key={i} className="h-28 w-full rounded-[10px]" />
              ))}
            </div>
          ) : scores.length === 0 ? (
            <PanelEmptyState
              visual="ideas"
              title="No scored ideas yet"
              body="Ideas show up after research and news are combined for your plan. Keep your listen list saved and spend unlocked so the next decision run can score names."
              steps={[
                'Save companies on your listen list',
                'Renew spend in Plans if spend is locked',
                'Wait for the next decision cycle, then refresh',
              ]}
              actionLabel="Refresh"
              onAction={() => void live.refetch()}
              actionBusy={live.isFetching}
            />
          ) : (
            <ul className="space-y-4">
              {scores.map((score) => {
                const company = companyById(score.companyId)
                const quote = quotes.find((q) => q.companyId === score.companyId)
                const linked = planIntents.find((i) => i.stockScoreId === score.id)
                const dims = [
                  { key: 'S', v: score.S },
                  { key: 'E', v: score.E },
                  { key: 'D', v: score.D },
                  { key: 'R', v: score.R },
                  { key: 'F', v: score.F },
                ]
                const passed = score.F * 100 >= score.gate
                return (
                  <li
                    key={score.id}
                    className="rounded-[10px] border border-border bg-surface-sunken/50 p-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="font-mono text-lg font-semibold text-fg">
                          {company?.ticker ?? score.companyId}
                          <span className="ml-2 text-sm font-normal text-fg-soft">
                            {company?.name}
                          </span>
                        </p>
                        <p className="mt-1 text-[11px] text-fg-disabled">
                          {passed
                            ? 'Cleared your score threshold'
                            : `Needs ${score.gate}+ to clear`}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {quote && (
                          <Badge
                            tone="chain"
                            className="normal-case tracking-normal"
                          >
                            ${quote.price.toFixed(2)}
                            {marketStatus === 'live' ? ' · live' : ''}
                          </Badge>
                        )}
                        <Badge tone={passed ? 'success' : 'danger'}>
                          Score {formatScorePct(score.F)}
                        </Badge>
                        {linked && (
                          <Badge
                            tone="brand"
                            className="normal-case tracking-normal"
                          >
                            {intentStatusLabel(linked.state)}
                          </Badge>
                        )}
                      </div>
                    </div>
                    <div className="mt-4 grid gap-2 sm:grid-cols-5">
                      {dims.map((d) => (
                        <div key={d.key}>
                          <div className="mb-1 flex justify-between font-mono text-[10px] text-fg-soft">
                            <span>{d.key}</span>
                            <span>{formatScorePct(d.v)}</span>
                          </div>
                          <div className="h-1.5 overflow-hidden rounded-full bg-neutral-tertiary">
                            <div
                              className={cn('h-full rounded-full', scoreBarTone(d.v))}
                              style={{ width: `${Math.round(d.v * 100)}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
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
