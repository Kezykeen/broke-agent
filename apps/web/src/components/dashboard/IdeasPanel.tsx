import { Badge } from '../ui/Badge'
import { Card, CardContent, CardHeader, CardTitle } from '../ui/Card'
import { useBook } from '../../providers/BookProvider'
import { companyById } from '../../data/companies'
import { intentStatusLabel } from '../../functions/intentCopy'
import { cn } from '../../lib/cn'

function barTone(v: number) {
  if (v >= 0.7) return 'bg-brand'
  if (v >= 0.45) return 'bg-[#6ea8ff]'
  return 'bg-fg-danger/70'
}

export function IdeasPanel() {
  const { scores, intents, quotes, marketStatus } = useBook()

  return (
    <div className="space-y-5 animate-fade-in">
      <Card>
        <CardHeader>
          <CardTitle>Scored ideas</CardTitle>
          <p className="mt-1 text-sm text-fg-soft">
            Research and news scores for your watch list. Live prices show when
            the market feed is up.
          </p>
        </CardHeader>
        <CardContent>
          {scores.length === 0 ? (
            <p className="text-sm text-fg-soft">
              No scores yet — ideas appear when research and news feeds publish.
            </p>
          ) : (
          <ul className="space-y-4">
            {scores.map((score) => {
              const company = companyById(score.companyId)
              const quote = quotes.find((q) => q.companyId === score.companyId)
              const linked = intents.find((i) => i.stockScoreId === score.id)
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
                        <Badge tone="chain" className="normal-case tracking-normal">
                          ${quote.price.toFixed(2)}
                          {marketStatus === 'live' ? ' · live' : ''}
                        </Badge>
                      )}
                      <Badge tone={passed ? 'success' : 'danger'}>
                        Score {(score.F * 100).toFixed(0)}
                      </Badge>
                      {linked && (
                        <Badge tone="brand" className="normal-case tracking-normal">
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
                          <span>{(d.v * 100).toFixed(0)}</span>
                        </div>
                        <div className="h-1.5 overflow-hidden rounded-full bg-neutral-tertiary">
                          <div
                            className={cn('h-full rounded-full', barTone(d.v))}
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
