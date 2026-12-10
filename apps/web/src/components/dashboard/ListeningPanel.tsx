import type { ClaimCluster } from '@broke-agent/contracts'
import { useNavigate } from 'react-router-dom'
import { Badge } from '../ui/Badge'
import { Card, CardContent, CardHeader, CardTitle } from '../ui/Card'
import { Skeleton } from '../ui/Skeleton'
import { PanelEmptyState } from '../shared/PanelEmptyState'
import { companyById } from '../../data/companies'
import { appPath } from '../../data/dashboardNav'
import {
  directionLabel,
  formatScorePct,
  scoreBarTone,
} from '../../functions/formatScorePct'
import { useNewsWatch } from '../../hooks/useNewsWatch'
import { useBook } from '../../providers/BookProvider'
import { cn } from '../../lib/cn'

function ClusterCard({ cluster }: { cluster: ClaimCluster }) {
  const topSources = cluster.sources.slice(0, 3)
  return (
    <div className="rounded-[8px] border border-border/80 bg-surface/80 p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="text-sm leading-snug text-fg">{cluster.claim}</p>
        <div className="flex shrink-0 gap-1.5">
          <Badge
            tone={
              cluster.direction > 0
                ? 'success'
                : cluster.direction < 0
                  ? 'danger'
                  : 'neutral'
            }
            className="normal-case tracking-normal"
          >
            {directionLabel(cluster.direction)}
          </Badge>
          <Badge tone="brand">V {Math.round(cluster.validity)}</Badge>
        </div>
      </div>
      <p className="mt-2 font-mono text-[10px] uppercase tracking-wider text-fg-disabled">
        {cluster.claimType} · conf {formatScorePct(cluster.confidence)}
      </p>
      {cluster.factors?.length > 0 && (
        <div className="mt-3 grid gap-1.5 sm:grid-cols-2">
          {cluster.factors.map((f) => (
            <div key={f.key} className="min-w-0">
              <div className="mb-0.5 flex justify-between gap-2 font-mono text-[10px] text-fg-soft">
                <span className="truncate">{f.key}</span>
                <span>{Math.round(f.score)}</span>
              </div>
              <p className="truncate text-[11px] text-fg-disabled" title={f.reason}>
                {f.reason}
              </p>
            </div>
          ))}
        </div>
      )}
      {topSources.length > 0 && (
        <ul className="mt-3 space-y-1 border-t border-border/60 pt-2">
          {topSources.map((s) => (
            <li key={`${s.url}-${s.publishedAt}`} className="min-w-0">
              <a
                href={s.url}
                target="_blank"
                rel="noreferrer"
                className="block truncate text-[12px] text-[#6ea8ff] hover:underline"
              >
                {s.publisher}
                <span className="text-fg-disabled"> · tier {s.tier}</span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export function ListeningPanel() {
  const navigate = useNavigate()
  const { watchedSymbols, bucket } = useBook()
  const { data, isLoading, isError, refetch, isFetching } =
    useNewsWatch(watchedSymbols)
  const gate =
    bucket.risk === 'conservative' ? 85 : bucket.risk === 'aggressive' ? 65 : 75

  return (
    <div className="space-y-5 animate-fade-in">
      <Card>
        <CardHeader className="flex flex-row items-start justify-between gap-3">
          <div>
            <CardTitle>News validity</CardTitle>
            <p className="mt-1 text-sm text-fg-soft">
              Clustered claims with validity scores. Your {bucket.risk} plan
              uses gate {gate}.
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
              title="Nothing to listen for yet"
              body="News validity follows your listen list. Add companies in Settings and we’ll watch filings, headlines, and posts for them."
              actionLabel="Open Settings"
              onAction={() => navigate(appPath('settings'))}
            />
          ) : isLoading ? (
            <div className="space-y-3">
              {Array.from({ length: 2 }).map((_, i) => (
                <Skeleton key={i} className="h-40 w-full rounded-[10px]" />
              ))}
            </div>
          ) : isError ? (
            <PanelEmptyState
              visual="offline"
              title="News feed unavailable"
              body="We couldn’t reach the news store. Once the database and worker are up, scored stories for your list will land here."
              actionLabel="Try again"
              onAction={() => void refetch()}
              actionBusy={isFetching}
            />
          ) : !data?.some((i) => i.score.length || i.clusters.length) ? (
            <PanelEmptyState
              visual="news"
              title="Listening for the next story"
              body="No scored clusters yet for your list. Fresh headlines are grouped, checked for validity, then shown with sources."
              steps={[
                'Keep the background worker running',
                'News is collected on a short schedule',
                'Refresh after a collect cycle to see clusters',
              ]}
              actionLabel="Refresh"
              onAction={() => void refetch()}
              actionBusy={isFetching}
            />
          ) : (
            <ul className="space-y-6">
              {data.map((item) => {
                const company = companyById(item.companyId)
                const gateScore =
                  item.score.find((s) => s.gate === gate) ?? item.score[0]
                const clusters = [...item.clusters].sort(
                  (a, b) => b.validity - a.validity,
                )
                return (
                  <li key={item.companyId} className="space-y-3">
                    <div className="flex flex-wrap items-end justify-between gap-2">
                      <div>
                        <p className="font-mono text-base font-semibold text-fg">
                          {company?.ticker ?? item.companyId.toUpperCase()}
                          <span className="ml-2 text-sm font-normal text-fg-soft">
                            {company?.name}
                          </span>
                        </p>
                      </div>
                      {gateScore && (
                        <div className="flex flex-wrap gap-2">
                          {(
                            [
                              ['S', gateScore.S],
                              ['E', gateScore.E],
                              ['D', gateScore.D],
                            ] as const
                          ).map(([k, v]) => (
                            <div key={k} className="w-14">
                              <div className="mb-1 flex justify-between font-mono text-[10px] text-fg-soft">
                                <span>{k}</span>
                                <span>{formatScorePct(v)}</span>
                              </div>
                              <div className="h-1 overflow-hidden rounded-full bg-neutral-tertiary">
                                <div
                                  className={cn(
                                    'h-full rounded-full',
                                    scoreBarTone(v),
                                  )}
                                  style={{
                                    width: `${Math.round(v * 100)}%`,
                                  }}
                                />
                              </div>
                            </div>
                          ))}
                          <Badge tone="neutral">gate {gateScore.gate}</Badge>
                        </div>
                      )}
                    </div>
                    {clusters.length === 0 ? (
                      <p className="text-sm text-fg-soft">
                        No open clusters for this name.
                      </p>
                    ) : (
                      <div className="grid gap-3 lg:grid-cols-2">
                        {clusters.slice(0, 6).map((c) => (
                          <ClusterCard key={c.id} cluster={c} />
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
