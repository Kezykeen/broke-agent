import { useNavigate } from 'react-router-dom'
import { Badge } from '../ui/Badge'
import { Card, CardContent, CardHeader, CardTitle } from '../ui/Card'
import { Skeleton } from '../ui/Skeleton'
import { PanelEmptyState } from '../shared/PanelEmptyState'
import { companyById } from '../../data/companies'
import { appPath } from '../../data/dashboardNav'
import { formatScorePct, scoreBarTone } from '../../functions/formatScorePct'
import { useResearchSignals } from '../../hooks/useResearchSignals'
import { useBook } from '../../providers/BookProvider'
import { cn } from '../../lib/cn'

export function ResearchPanel() {
  const navigate = useNavigate()
  const { watchedSymbols, quotes, marketStatus } = useBook()
  const { data, isLoading, isError, error, refetch, isFetching } =
    useResearchSignals(watchedSymbols)
  const offline =
    isError &&
    ((error as Error)?.message?.includes('503') ||
      (error as Error)?.message?.includes('Database') ||
      (error as Error)?.message?.includes('POSTGRES'))

  return (
    <div className="space-y-5 animate-fade-in">
      <Card>
        <CardHeader className="flex flex-row items-start justify-between gap-3">
          <div>
            <CardTitle>Research signal</CardTitle>
            <p className="mt-1 text-sm text-fg-soft">
              Nightly R for your listen list — momentum, trend, and risk from
              the research pipeline.
            </p>
          </div>
          <button
            type="button"
            className="font-mono text-[11px] uppercase tracking-wider text-fg-soft transition-colors hover:text-fg"
            onClick={() => void refetch()}
            disabled={isFetching}
          >
            {isFetching ? 'Refreshing…' : 'Refresh'}
          </button>
        </CardHeader>
        <CardContent>
          {watchedSymbols.length === 0 ? (
            <PanelEmptyState
              visual="listen"
              title="Pick names to research"
              body="Research scores follow the stocks on your open plans. Add a few companies on a plan to get started."
              actionLabel="Open Plans"
              onAction={() => navigate(appPath('plans'))}
            />
          ) : isLoading ? (
            <div className="space-y-3">
              {Array.from({ length: 3 }).map((_, i) => (
                <Skeleton key={i} className="h-24 w-full rounded-[10px]" />
              ))}
            </div>
          ) : isError ? (
            <PanelEmptyState
              visual="offline"
              title={offline ? 'Research is offline' : 'Couldn’t load research'}
              body={
                offline
                  ? 'The research database isn’t reachable right now. Once it’s back, signals for your list will show here.'
                  : 'Something went wrong loading research. Try again in a moment.'
              }
              actionLabel="Try again"
              onAction={() => void refetch()}
              actionBusy={isFetching}
            />
          ) : !data?.length ? (
            <PanelEmptyState
              visual="research"
              title="Waiting on tonight’s research"
              body="Momentum and risk scores appear after the overnight research run finishes for your listen list."
              steps={[
                'Keep each plan’s stocks saved on that plan',
                'Leave the background worker running',
                'Refresh this page after the next research cycle',
              ]}
              actionLabel="Refresh"
              onAction={() => void refetch()}
              actionBusy={isFetching}
            />
          ) : (
            <ul className="space-y-4">
              {data.map((signal) => {
                const company = companyById(signal.companyId)
                const quote = quotes.find((q) => q.companyId === signal.companyId)
                const comps = Object.entries(signal.components).filter(
                  ([, v]) => v != null,
                ) as [string, number][]
                return (
                  <li
                    key={`${signal.companyId}:${signal.date}`}
                    className="rounded-[10px] border border-border bg-surface-sunken/50 p-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="font-mono text-lg font-semibold text-fg">
                          {company?.ticker ?? signal.companyId.toUpperCase()}
                          <span className="ml-2 text-sm font-normal text-fg-soft">
                            {company?.name}
                          </span>
                        </p>
                        <p className="mt-1 font-mono text-[11px] text-fg-disabled">
                          As of {signal.date} · {signal.signalVersion}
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
                        <Badge tone={signal.R >= 0.55 ? 'success' : 'neutral'}>
                          R {formatScorePct(signal.R)}
                        </Badge>
                      </div>
                    </div>
                    {comps.length > 0 && (
                      <div className="mt-4 grid gap-2 sm:grid-cols-3 lg:grid-cols-4">
                        {comps.map(([key, v]) => (
                          <div key={key}>
                            <div className="mb-1 flex justify-between font-mono text-[10px] text-fg-soft">
                              <span className="truncate">{key}</span>
                              <span>{formatScorePct(v)}</span>
                            </div>
                            <div className="h-1.5 overflow-hidden rounded-full bg-neutral-tertiary">
                              <div
                                className={cn(
                                  'h-full rounded-full',
                                  scoreBarTone(v),
                                )}
                                style={{
                                  width: `${Math.max(0, Math.min(100, Math.round(v * 100)))}%`,
                                }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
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
