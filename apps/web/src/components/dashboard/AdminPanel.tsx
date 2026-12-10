import type { ReactNode } from 'react'
import { AlertTriangle, CheckCircle2 } from 'lucide-react'
import { Badge } from '../ui/Badge'
import { Card, CardContent, CardHeader, CardTitle } from '../ui/Card'
import { Skeleton } from '../ui/Skeleton'
import { useBook } from '../../providers/BookProvider'
import { useAdminOverview } from '../../hooks/useAdminOverview'
import type { AdminOverview, JobSummary } from '../../lib/adminApi'
import { cn } from '../../lib/cn'

/** "3m ago", "2h ago", "4d ago"; "never" for null. */
function ago(at: string | null | undefined, now: number): string {
  if (!at) return 'never'
  const mins = Math.round((now - Date.parse(at)) / 60_000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins}m ago`
  if (mins < 48 * 60) return `${Math.round(mins / 60)}h ago`
  return `${Math.round(mins / 1440)}d ago`
}

const usd = (v: number) => `$${v.toFixed(v < 1 ? 3 : 2)}`

function Stat({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: string; tone?: 'danger' | 'warning' }) {
  return (
    <div className="rounded-[8px] border border-border bg-surface-sunken/50 px-3 py-2.5">
      <p className="font-mono text-[10px] uppercase tracking-wider text-fg-soft">{label}</p>
      <p className={cn('mt-1 text-lg font-semibold text-fg', tone === 'danger' && 'text-fg-danger', tone === 'warning' && 'text-fg-warning')}>{value}</p>
      {hint && <p className="mt-0.5 text-[11px] text-fg-disabled">{hint}</p>}
    </div>
  )
}

function Counts({ counts }: { counts: Record<string, number> }) {
  const entries = Object.entries(counts).filter(([, n]) => n > 0)
  if (!entries.length) return <span className="text-fg-disabled">none</span>
  const tone = (k: string) =>
    k === 'failed' || k === 'rejected' ? 'danger' : k === 'completed' || k === 'confirmed' || k === 'clustered' || k === 'buy' ? 'success' : k === 'active' || k === 'retry' ? 'warning' : 'neutral'
  return (
    <span className="flex flex-wrap gap-1">
      {entries.map(([k, n]) => (
        <Badge key={k} tone={tone(k)} className="normal-case tracking-normal">{k} {n}</Badge>
      ))}
    </span>
  )
}

function JobRow({ job, now }: { job: JobSummary; now: number }) {
  return (
    <tr className="border-t border-border align-top">
      <td className="py-2 pr-3">
        <p className="font-mono text-[13px] text-fg">{job.name}</p>
        <p className="text-[11px] text-fg-disabled">{job.owner}</p>
      </td>
      <td className="py-2 pr-3 font-mono text-[11px] text-fg-soft">{job.schedule ?? 'on demand'}</td>
      <td className="py-2 pr-3"><Counts counts={job.last24h} /></td>
      <td className="py-2 pr-3 text-[12px] text-fg-soft">
        {job.active > 0 && <Badge tone="warning" className="mr-1 normal-case tracking-normal">running {job.active}</Badge>}
        {job.queued > 0 && <Badge tone="info" className="normal-case tracking-normal">queued {job.queued}</Badge>}
        {!job.active && !job.queued && 'idle'}
      </td>
      <td className="py-2 pr-3 text-[12px] text-fg-soft">{ago(job.lastCompletedAt, now)}</td>
      <td className="max-w-[280px] py-2 text-[12px]">
        {job.lastFailedAt ? (
          <span className="text-fg-danger" title={job.lastError ?? undefined}>
            {ago(job.lastFailedAt, now)}: {job.lastError?.slice(0, 90) ?? 'failed'}
          </span>
        ) : (
          <span className="text-fg-disabled">none</span>
        )}
      </td>
    </tr>
  )
}

function Overview({ o }: { o: AdminOverview }) {
  const now = Date.parse(o.generatedAt)
  const { news, research, decisions } = o.pipeline
  const llm = o.spend.llm
  const spendPct = Math.min(100, Math.round((llm.todayUsd / llm.capUsd) * 100))

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader><CardTitle>Needs attention</CardTitle></CardHeader>
        <CardContent>
          {o.warnings.length === 0 ? (
            <p className="flex items-center gap-2 text-sm text-fg-success"><CheckCircle2 className="size-4" /> All clear</p>
          ) : (
            <ul className="space-y-2">
              {o.warnings.map((w) => (
                <li key={w} className="flex gap-2 text-sm text-fg"><AlertTriangle className="mt-0.5 size-4 shrink-0 text-fg-warning" />{w}</li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Jobs</CardTitle>
          <p className="mt-1 text-sm text-fg-soft">
            {o.jobs.available ? 'pg-boss queues: the last 24 hours, what is running now, the last success and the last failure.' : o.jobs.note}
          </p>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left">
            <thead>
              <tr className="font-mono text-[10px] uppercase tracking-wider text-fg-soft">
                <th className="pb-2 pr-3 font-normal">Queue</th>
                <th className="pb-2 pr-3 font-normal">Schedule</th>
                <th className="pb-2 pr-3 font-normal">Last 24h</th>
                <th className="pb-2 pr-3 font-normal">Now</th>
                <th className="pb-2 pr-3 font-normal">Last success</th>
                <th className="pb-2 font-normal">Last failure</th>
              </tr>
            </thead>
            <tbody>{o.jobs.queues.map((j) => <JobRow key={j.name} job={j} now={now} />)}</tbody>
          </table>
        </CardContent>
      </Card>

      <div className="grid gap-5 xl:grid-cols-3">
        <Card>
          <CardHeader><CardTitle>News flow</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <Stat label="Last stored" value={ago(news.lastFetchedAt, now)} />
              <Stat label="Stored 24h" value={news.fetched24h} />
              <Stat label="Waiting" value={news.pendingAnalysis} hint="not analysed yet" tone={news.pendingAnalysis > 100 ? 'warning' : undefined} />
              <Stat label="Live clusters" value={news.liveClusters} hint="last 48h" />
            </div>
            <div className="text-sm">
              <p className="mb-1 text-fg-soft">Analysed in 24h</p>
              <Counts counts={news.analysed24h} />
              {news.injectionFlags24h > 0 && <p className="mt-2 text-fg-warning">{news.injectionFlags24h} flagged for prompt injection</p>}
            </div>
            <div className="text-sm">
              <p className="mb-1 text-fg-soft">Collectors</p>
              {news.collectors.length === 0 ? <span className="text-fg-disabled">none have run</span> : (
                <ul className="space-y-0.5 font-mono text-[12px]">
                  {news.collectors.map((c) => <li key={c.collector} className="flex justify-between"><span>{c.collector}</span><span className="text-fg-soft">{ago(c.updatedAt, now)}</span></li>)}
                </ul>
              )}
            </div>
            <p className="text-[12px] text-fg-soft">Last news score {ago(news.lastNewsScoreAt, now)}</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Research and prices</CardTitle></CardHeader>
          <CardContent className="grid grid-cols-2 gap-2">
            <Stat label="Prices up to" value={research.lastPriceDate ?? 'none'} />
            <Stat label="Signals for" value={research.lastSignalDate ?? 'none'} hint={`${research.signalsOnLastDate} stocks`} />
            <Stat label="Last price mark" value={ago(research.lastMarkAt, now)} hint={`${research.marksOnLastSlot} tokens`} />
            <Stat label="Stale marks" value={research.staleMarks} tone={research.staleMarks ? 'warning' : undefined} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Decisions and fills</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <Stat label="Last decision" value={ago(decisions.lastScoreAt, now)} />
              <Stat label="Last intent" value={ago(o.trading.lastIntentAt, now)} />
              <Stat label="Wallet books" value={o.trading.walletBooks} />
              <Stat label="Buckets" value={Object.values(o.trading.buckets).reduce((s, n) => s + n, 0)} hint={Object.entries(o.trading.buckets).map(([k, n]) => `${n} ${k}`).join(', ') || undefined} />
            </div>
            <div className="text-sm"><p className="mb-1 text-fg-soft">Decisions in 24h</p><Counts counts={decisions.scores24h} /></div>
            <div className="text-sm"><p className="mb-1 text-fg-soft">Order intents by state</p><Counts counts={o.trading.intentsByState} /></div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader><CardTitle>Spend today</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div>
            <div className="mb-1 flex justify-between text-sm">
              <span className="text-fg">LLM {usd(llm.todayUsd)} of {usd(llm.capUsd)}</span>
              <span className="font-mono text-[12px] text-fg-soft">{llm.calls} calls · {llm.cacheHits} cached · {llm.errors} errors{llm.unpriced ? ` · ${llm.unpriced} unpriced` : ''}</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-neutral-tertiary">
              <div className={cn('h-full rounded-full', spendPct >= 100 ? 'bg-danger' : spendPct >= 80 ? 'bg-warning' : 'bg-brand')} style={{ width: `${spendPct}%` }} />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <p className="mb-1 text-sm text-fg-soft">By task</p>
              {llm.byTask.length === 0 ? <span className="text-sm text-fg-disabled">no calls today</span> : (
                <ul className="space-y-0.5 font-mono text-[12px]">
                  {llm.byTask.map((t) => <li key={t.task} className="flex justify-between"><span>{t.task}</span><span className="text-fg-soft">{t.calls} · {usd(t.usd)}</span></li>)}
                </ul>
              )}
            </div>
            <div>
              <p className="mb-1 text-sm text-fg-soft">Rate-limited APIs</p>
              {o.spend.apiUsage.length === 0 ? <span className="text-sm text-fg-disabled">no calls today</span> : (
                <ul className="space-y-0.5 font-mono text-[12px]">
                  {o.spend.apiUsage.map((a) => <li key={a.source} className="flex justify-between"><span>{a.source}</span><span className="text-fg-soft">{a.count}</span></li>)}
                </ul>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Recent runs</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto">
          {o.runs.length === 0 ? <p className="text-sm text-fg-disabled">No runs recorded yet.</p> : (
            <table className="w-full min-w-[640px] text-left">
              <thead>
                <tr className="font-mono text-[10px] uppercase tracking-wider text-fg-soft">
                  <th className="pb-2 pr-3 font-normal">Job</th>
                  <th className="pb-2 pr-3 font-normal">Key</th>
                  <th className="pb-2 pr-3 font-normal">Status</th>
                  <th className="pb-2 pr-3 font-normal">Started</th>
                  <th className="pb-2 pr-3 font-normal">Took</th>
                  <th className="pb-2 font-normal">Result</th>
                </tr>
              </thead>
              <tbody>
                {o.runs.map((r) => (
                  <tr key={r.id} className="border-t border-border align-top text-[12px]">
                    <td className="py-1.5 pr-3 font-mono text-fg">{r.job}</td>
                    <td className="py-1.5 pr-3 font-mono text-fg-soft">{r.key}</td>
                    <td className="py-1.5 pr-3"><Badge tone={r.status === 'done' ? 'success' : r.status === 'failed' ? 'danger' : 'warning'}>{r.status}</Badge></td>
                    <td className="py-1.5 pr-3 text-fg-soft">{ago(r.startedAt, now)}</td>
                    <td className="py-1.5 pr-3 text-fg-soft">{r.durationSec === null ? '…' : `${r.durationSec}s`}</td>
                    <td className="max-w-[320px] truncate py-1.5 font-mono text-[11px] text-fg-soft" title={r.error ?? JSON.stringify(r.stats)}>
                      {r.error ? <span className="text-fg-danger">{r.error}</span> : r.stats ? JSON.stringify(r.stats) : ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

/** Admin monitoring. Only rendered for allowlisted wallets; the server enforces it too. */
export function AdminPanel() {
  const { userId, authHeaders, bookHydrating } = useBook()
  const q = useAdminOverview(userId, authHeaders, Boolean(userId && userId !== 'anon' && !bookHydrating))

  return (
    <div className="space-y-5 animate-fade-in">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-fg-soft">
          {q.data ? `Updated ${ago(q.data.generatedAt, Date.now())} · refreshes every 30s` : 'Jobs, flows, fills and spend across the whole system.'}
        </p>
        <button
          type="button"
          className="font-mono text-[11px] uppercase tracking-wider text-fg-soft transition-colors hover:text-fg"
          onClick={() => void q.refetch()}
          disabled={q.isFetching}
        >
          {q.isFetching ? 'Refreshing…' : 'Refresh'}
        </button>
      </div>
      {q.isError ? (
        <Card><CardContent className="py-6 text-sm text-fg-danger">Could not load admin data: {(q.error as Error).message}</CardContent></Card>
      ) : !q.data ? (
        <div className="space-y-3">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-32 w-full rounded-[10px]" />)}</div>
      ) : (
        <Overview o={q.data} />
      )}
    </div>
  )
}
