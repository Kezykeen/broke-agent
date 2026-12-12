import type { ReactNode } from 'react'
import { AlertTriangle, CheckCircle2 } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { Badge } from '../ui/Badge'
import { Card, CardContent, CardHeader, CardTitle } from '../ui/Card'
import { Skeleton } from '../ui/Skeleton'
import { Tooltip } from '../ui/Tooltip'
import { useBook } from '../../providers/BookProvider'
import { useAdminOverview } from '../../hooks/useAdminOverview'
import { AdminActionsTab } from './AdminActionsTab'
import { AdminDatabaseTab } from './AdminDatabaseTab'
import { AdminErrorsTab } from './AdminErrorsTab'
import { AdminTradesTab } from './AdminTradesTab'
import { IdeasPanel } from './IdeasPanel'
import { ListeningPanel } from './ListeningPanel'
import { ResearchPanel } from './ResearchPanel'
import type { AdminOverview, JobSummary } from '../../lib/adminApi'
import { cn } from '../../lib/cn'

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** "3m ago", "2h ago", "4d ago" relative to the snapshot time; "never" for null. */
function ago(at: string | null | undefined, now: number): string {
  if (!at) return 'never'
  const mins = Math.round((now - Date.parse(at)) / 60_000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins}m ago`
  if (mins < 48 * 60) return `${Math.round(mins / 60)}h ago`
  return `${Math.round(mins / 1440)}d ago`
}

const usd = (v: number) => `$${v.toFixed(v < 1 ? 3 : 2)}`

/** A header with an explanation on hover or keyboard focus (a dotted underline marks it). */
function Hint({ tip, children, align = 'center' }: { tip: string; children: ReactNode; align?: 'center' | 'start' | 'end' }) {
  return (
    <Tooltip content={tip} align={align}>
      <span tabIndex={0} className="cursor-help underline decoration-dotted decoration-fg-disabled underline-offset-4 outline-none focus-visible:text-fg">
        {children}
      </span>
    </Tooltip>
  )
}

function SectionTitle({ tip, children }: { tip: string; children: ReactNode }) {
  return <CardTitle><Hint tip={tip} align="start">{children}</Hint></CardTitle>
}

function Th({ tip, children, first }: { tip: string; children: ReactNode; first?: boolean }) {
  return (
    <th className="pb-2 pr-3 font-normal">
      <Hint tip={tip} align={first ? 'start' : 'center'}>{children}</Hint>
    </th>
  )
}

function Stat({ label, tip, value, hint, tone }: { label: string; tip: string; value: ReactNode; hint?: string; tone?: 'danger' | 'warning' }) {
  return (
    <div className="rounded-[8px] border border-border bg-surface-sunken/50 px-3 py-2.5">
      <p className="font-mono text-[10px] uppercase tracking-wider text-fg-soft"><Hint tip={tip} align="start">{label}</Hint></p>
      <p className={cn('mt-1 text-lg font-semibold text-fg', tone === 'danger' && 'text-fg-danger', tone === 'warning' && 'text-fg-warning')}>{value}</p>
      {hint && <p className="mt-0.5 text-[11px] text-fg-disabled">{hint}</p>}
    </div>
  )
}

function Label({ tip, children }: { tip: string; children: ReactNode }) {
  return <p className="mb-1 text-sm text-fg-soft"><Hint tip={tip} align="start">{children}</Hint></p>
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

const TABLE_HEAD = 'font-mono text-[10px] uppercase tracking-wider text-fg-soft'

// ---------------------------------------------------------------------------
// Tabs
// ---------------------------------------------------------------------------

function HealthTab({ o, now }: { o: AdminOverview; now: number }) {
  const failingJobs = o.jobs.queues.filter((j) => (j.last24h.failed ?? 0) > 0).length
  const llm = o.spend.llm
  const lastStart = o.jobs.lastStartedAt ?? null
  const idleMin = lastStart ? (now - Date.parse(lastStart)) / 60_000 : null
  const workerState: { label: string; hint?: string; tone?: 'danger' | 'warning' } = !o.jobs.available
    ? { label: 'Never started', tone: 'danger' }
    : idleMin !== null && idleMin <= 20
      ? { label: 'Running', hint: `last job ${ago(lastStart, now)}` }
      : { label: 'Stopped', hint: `last job ${ago(lastStart, now)}`, tone: 'warning' }
  return (
    <div className="space-y-5">
      <Card>
        <CardHeader><SectionTitle tip="Problems found in the latest snapshot, worked out from jobs, data freshness and spend. Each one says what to check.">Needs attention</SectionTitle></CardHeader>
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
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-6">
        <Stat label="Worker" tip="The background process (yarn workspace @broke-agent/scheduler worker) that runs every scheduled job. Running = a job started in the last 20 minutes. One-off CLI commands do not count." value={workerState.label} hint={workerState.hint} tone={workerState.tone} />
        <Stat label="Jobs failing" tip="Job queues with at least one failed run in the last 24 hours. Details on the Jobs tab." value={failingJobs} tone={failingJobs ? 'danger' : undefined} />
        <Stat label="Last news" tip="When the newest article was stored. news.collect should add items every 10 minutes during the day." value={ago(o.pipeline.news.lastFetchedAt, now)} />
        <Stat label="Last price mark" tip="When prices.watch last read token prices. It runs every 15 minutes." value={ago(o.pipeline.research.lastMarkAt, now)} />
        <Stat
          label="Gas wallet"
          tip="ETH in the server wallet that pays network fees for every trade (SPENDER_PRIVATE_KEY). Trading pauses with GAS_LOW when it can't pay for one more trade."
          value={!o.trading.gas ? 'unknown' : !o.trading.gas.address ? 'not set' : `${Number(o.trading.gas.balanceEth).toFixed(4)} ETH`}
          hint={o.trading.gas?.address ? (o.trading.gas.error ? 'could not read balance' : `about ${o.trading.gas.tradesLeft} trades left`) : undefined}
          tone={!o.trading.gas || !o.trading.gas.address || o.trading.gas.empty ? 'danger' : o.trading.gas.low ? 'warning' : undefined}
        />
        <Stat label="LLM spend" tip="Model cost so far today (UTC) against the daily cap. News analysis pauses when the cap is reached." value={`${usd(llm.todayUsd)} / ${usd(llm.capUsd)}`} tone={llm.todayUsd >= llm.capUsd ? 'danger' : llm.todayUsd >= llm.capUsd * 0.8 ? 'warning' : undefined} />
      </div>
    </div>
  )
}

function JobRow({ job, now }: { job: JobSummary; now: number }) {
  return (
    <tr className="border-t border-border align-top">
      <td className="py-2 pr-3">
        <p className="font-mono text-[13px] text-fg">{job.name}</p>
        <p className="text-[11px] text-fg-disabled">{job.owner}</p>
        {job.description && <p className="mt-1 max-w-[360px] text-[12px] leading-snug text-fg-soft">{job.description}</p>}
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

function JobsTab({ o, now }: { o: AdminOverview; now: number }) {
  return (
    <Card>
      <CardHeader>
        <SectionTitle tip="Every background job the worker runs, from the scheduler's job list. Counts come from the pg-boss queue tables.">Jobs</SectionTitle>
        <p className="mt-1 text-sm text-fg-soft">
          {o.jobs.available ? 'The last 24 hours, what is running now, the last success and the last failure.' : o.jobs.note}
        </p>
      </CardHeader>
      <CardContent className="overflow-x-auto pb-24">
        <table className="w-full min-w-[760px] text-left">
          <thead>
            <tr className={TABLE_HEAD}>
              <Th first tip="The job's queue name, which part of the system owns it, and what it does.">Queue</Th>
              <Th tip="When it runs (cron, UTC unless a time zone is shown). On-demand jobs are started by other jobs.">Schedule</Th>
              <Th tip="Runs created in the last 24 hours, by state: completed, failed, retry, cancelled.">Last 24h</Th>
              <Th tip="Runs executing right now, and runs waiting their turn.">Now</Th>
              <Th tip="When a run of this job last finished successfully.">Last success</Th>
              <Th tip="The most recent failed run and its error message. Hover the error to read all of it.">Last failure</Th>
            </tr>
          </thead>
          <tbody>{o.jobs.queues.map((j) => <JobRow key={j.name} job={j} now={now} />)}</tbody>
        </table>
      </CardContent>
    </Card>
  )
}

function RunsTab({ o, now }: { o: AdminOverview; now: number }) {
  return (
    <Card>
      <CardHeader><SectionTitle tip="The last 40 runs our own code recorded in the runs table, newest first.">Recent runs</SectionTitle></CardHeader>
      <CardContent className="overflow-x-auto pb-24">
        {o.runs.length === 0 ? <p className="text-sm text-fg-disabled">No runs recorded yet.</p> : (
          <table className="w-full min-w-[640px] text-left">
            <thead>
              <tr className={TABLE_HEAD}>
                <Th first tip="The job that did the work.">Job</Th>
                <Th tip="The run's key, such as its date or company. A second run with the same key does not repeat finished work.">Key</Th>
                <Th tip="running, done or failed.">Status</Th>
                <Th tip="When the run started.">Started</Th>
                <Th tip="How long it took. '…' means it has not finished.">Took</Th>
                <Th tip="The error for a failed run, otherwise the counts it recorded. Hover a row to read all of it.">Result</Th>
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
  )
}

function FlowsTab({ o, now }: { o: AdminOverview; now: number }) {
  const { news, research, decisions } = o.pipeline
  return (
    <div className="grid gap-5 xl:grid-cols-3">
      <Card>
        <CardHeader><SectionTitle tip="Articles collected from news feeds, analysed by the model, and grouped into claims that feed the news score.">News flow</SectionTitle></CardHeader>
        <CardContent className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <Stat label="Last stored" tip="When the newest article was saved by news.collect." value={ago(news.lastFetchedAt, now)} />
            <Stat label="Stored 24h" tip="Articles saved in the last 24 hours, after duplicates were removed." value={news.fetched24h} />
            <Stat label="Waiting" tip="Articles from the last 48 hours not analysed yet. news.run and news.event work through these." value={news.pendingAnalysis} hint="not analysed yet" tone={news.pendingAnalysis > 100 ? 'warning' : undefined} />
            <Stat label="Live clusters" tip="Claim clusters updated in the last 48 hours: groups of articles making the same claim about a company." value={news.liveClusters} hint="last 48h" />
          </div>
          <div className="text-sm">
            <Label tip="What analysis decided for each article in the last 24 hours: clustered (used), not_news, off_topic, rejected (quote check failed) or stale.">Analysed in 24h</Label>
            <Counts counts={news.analysed24h} />
            {news.injectionFlags24h > 0 && <p className="mt-2 text-fg-warning">{news.injectionFlags24h} flagged for prompt injection</p>}
          </div>
          <div className="text-sm">
            <Label tip="Each news source and when it last fetched. A source that stops updating is likely out of quota or failing.">Collectors</Label>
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
        <CardHeader><SectionTitle tip="Daily prices and research signals for each stock, and the live on-chain token prices.">Research and prices</SectionTitle></CardHeader>
        <CardContent className="grid grid-cols-2 gap-2">
          <Stat label="Prices up to" tip="The latest trading day with stored daily prices. prices.update fills this after the US close." value={research.lastPriceDate ?? 'none'} />
          <Stat label="Signals for" tip="The latest day research.compute produced signals, and how many stocks have one." value={research.lastSignalDate ?? 'none'} hint={`${research.signalsOnLastDate} stocks`} />
          <Stat label="Last price mark" tip="When prices.watch last read token prices (DEX and NAV). It runs every 15 minutes." value={ago(research.lastMarkAt, now)} hint={`${research.marksOnLastSlot} tokens`} />
          <Stat label="Stale marks" tip="Tokens in the latest price read whose price is too old or missing." value={research.staleMarks} tone={research.staleMarks ? 'warning' : undefined} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader><SectionTitle tip="Scores from decisions.run and the order intents (fills) they create for each plan.">Decisions and fills</SectionTitle></CardHeader>
        <CardContent className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <Stat label="Last decision" tip="When decisions.run last scored a stock." value={ago(decisions.lastScoreAt, now)} />
            <Stat label="Last intent" tip="When the last order intent (a planned buy or sell) was created." value={ago(o.trading.lastIntentAt, now)} />
            <Stat label="Wallet books" tip="Wallets with a saved book: their preferences, fills, budget and spend permission." value={o.trading.walletBooks} />
            <Stat label="Buckets" tip="Users' investment plans, by status (active, paused, closed)." value={Object.values(o.trading.buckets).reduce((s, n) => s + n, 0)} hint={Object.entries(o.trading.buckets).map(([k, n]) => `${n} ${k}`).join(', ') || undefined} />
          </div>
          <div className="text-sm"><Label tip="Stock scores in the last 24 hours, by the action they recommended.">Decisions in 24h</Label><Counts counts={decisions.scores24h} /></div>
          <div className="text-sm"><Label tip="All order intents by where they are now, from suggested to confirmed on chain or failed.">Order intents by state</Label><Counts counts={o.trading.intentsByState} /></div>
        </CardContent>
      </Card>
    </div>
  )
}

function SpendTab({ o }: { o: AdminOverview }) {
  const llm = o.spend.llm
  const spendPct = Math.min(100, Math.round((llm.todayUsd / llm.capUsd) * 100))
  return (
    <Card>
      <CardHeader><SectionTitle tip="Money and quota used today (UTC day): model calls and rate-limited data APIs.">Spend today</SectionTitle></CardHeader>
      <CardContent className="space-y-4">
        <div>
          <div className="mb-1 flex flex-wrap justify-between gap-2 text-sm">
            <Hint tip="Model cost so far today against the daily cap (LLM_DAILY_BUDGET_USD). At the cap, analysis stops until tomorrow." align="start"><span className="text-fg">LLM {usd(llm.todayUsd)} of {usd(llm.capUsd)}</span></Hint>
            <Hint tip="Calls made today. Cached answers cost nothing; errors are failed calls; unpriced calls have no known cost." align="end"><span className="font-mono text-[12px] text-fg-soft">{llm.calls} calls · {llm.cacheHits} cached · {llm.errors} errors{llm.unpriced ? ` · ${llm.unpriced} unpriced` : ''}</span></Hint>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-neutral-tertiary">
            <div className={cn('h-full rounded-full', spendPct >= 100 ? 'bg-danger' : spendPct >= 80 ? 'bg-warning' : 'bg-brand')} style={{ width: `${spendPct}%` }} />
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label tip="Calls and cost today for each inference task, such as tagging news or extracting claims.">By task</Label>
            {llm.byTask.length === 0 ? <span className="text-sm text-fg-disabled">no calls today</span> : (
              <ul className="space-y-0.5 font-mono text-[12px]">
                {llm.byTask.map((t) => <li key={t.task} className="flex justify-between"><span>{t.task}</span><span className="text-fg-soft">{t.calls} · {usd(t.usd)}</span></li>)}
              </ul>
            )}
          </div>
          <div>
            <Label tip="Calls today to data providers with daily limits, such as Finnhub. Compare with each provider's quota.">Rate-limited APIs</Label>
            {o.spend.apiUsage.length === 0 ? <span className="text-sm text-fg-disabled">no calls today</span> : (
              <ul className="space-y-0.5 font-mono text-[12px]">
                {o.spend.apiUsage.map((a) => <li key={a.source} className="flex justify-between"><span>{a.source}</span><span className="text-fg-soft">{a.count}</span></li>)}
              </ul>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  )
}

const TABS = [
  { id: 'health', label: 'Health' },
  { id: 'trades', label: 'Trades' },
  { id: 'errors', label: 'Errors' },
  { id: 'jobs', label: 'Jobs' },
  { id: 'runs', label: 'Runs' },
  { id: 'flows', label: 'Data flows' },
  { id: 'spend', label: 'Spend' },
  { id: 'actions', label: 'Actions' },
  { id: 'database', label: 'Database' },
  // The agent's working, moved out of the user menu (usability plan, Dec 2026).
  { id: 'ideas', label: 'Ideas' },
  { id: 'research', label: 'Research' },
  { id: 'news', label: 'News' },
] as const

/** Tabs that read their own data, so they show even while the overview loads or fails. */
const STANDALONE_TABS = new Set<TabId>(['trades', 'errors', 'actions', 'database', 'ideas', 'research', 'news'])
type TabId = (typeof TABS)[number]['id']

/** The red or amber count shown on a tab, so problems are visible from any tab. */
function tabCount(id: TabId, o: AdminOverview): { n: number; tone: 'danger' | 'warning' } | null {
  if (id === 'health' && o.warnings.length) return { n: o.warnings.length, tone: 'warning' }
  if (id === 'jobs') {
    const n = o.jobs.queues.filter((j) => (j.last24h.failed ?? 0) > 0).length
    return n ? { n, tone: 'danger' } : null
  }
  if (id === 'runs') {
    const n = o.runs.filter((r) => r.status === 'failed').length
    return n ? { n, tone: 'danger' } : null
  }
  return null
}

// ---------------------------------------------------------------------------
// Panel
// ---------------------------------------------------------------------------

/** Admin monitoring. Only rendered for allowlisted wallets; the server enforces it too. */
export function AdminPanel() {
  const { userId, authHeaders, bookHydrating } = useBook()
  const q = useAdminOverview(userId, authHeaders, Boolean(userId && userId !== 'anon' && !bookHydrating))
  const [params, setParams] = useSearchParams()
  const tab: TabId = TABS.find((t) => t.id === params.get('tab'))?.id ?? 'health'
  const now = q.data ? Date.parse(q.data.generatedAt) : 0

  return (
    <div className="space-y-5 animate-fade-in">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border">
        <div role="tablist" aria-label="Admin sections" className="-mb-px flex gap-1 overflow-x-auto">
          {TABS.map((t) => {
            const count = q.data ? tabCount(t.id, q.data) : null
            const selected = tab === t.id
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setParams((p) => { p.set('tab', t.id); return p }, { replace: true })}
                className={cn(
                  'flex shrink-0 items-center gap-2 border-b-2 px-3 py-2 text-sm font-medium transition-colors',
                  selected ? 'border-brand text-fg' : 'border-transparent text-fg-soft hover:text-fg',
                )}
              >
                {t.label}
                {count && <Badge tone={count.tone} className="px-1.5 py-0 normal-case tracking-normal">{count.n}</Badge>}
              </button>
            )
          })}
        </div>
        <div className="flex items-center gap-3 pb-2">
          {q.data && <span className="text-[12px] text-fg-disabled">Updated {new Date(q.dataUpdatedAt).toLocaleTimeString()} · every 30s</span>}
          <button
            type="button"
            className="font-mono text-[11px] uppercase tracking-wider text-fg-soft transition-colors hover:text-fg"
            onClick={() => void q.refetch()}
            disabled={q.isFetching}
          >
            {q.isFetching ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>
      </div>

      {STANDALONE_TABS.has(tab) ? (
        <div role="tabpanel">
          {tab === 'trades' && <AdminTradesTab userId={userId} authHeaders={authHeaders} />}
          {tab === 'errors' && <AdminErrorsTab userId={userId} authHeaders={authHeaders} />}
          {tab === 'actions' && <AdminActionsTab userId={userId} authHeaders={authHeaders} />}
          {tab === 'database' && <AdminDatabaseTab userId={userId} authHeaders={authHeaders} />}
          {tab === 'ideas' && <IdeasPanel />}
          {tab === 'research' && <ResearchPanel />}
          {tab === 'news' && <ListeningPanel />}
        </div>
      ) : q.isError ? (
        <Card><CardContent className="py-6 text-sm text-fg-danger">Could not load admin data: {(q.error as Error).message}</CardContent></Card>
      ) : !q.data ? (
        <div className="space-y-3">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-32 w-full rounded-[10px]" />)}</div>
      ) : (
        <div role="tabpanel">
          {tab === 'health' && <HealthTab o={q.data} now={now} />}
          {tab === 'jobs' && <JobsTab o={q.data} now={now} />}
          {tab === 'runs' && <RunsTab o={q.data} now={now} />}
          {tab === 'flows' && <FlowsTab o={q.data} now={now} />}
          {tab === 'spend' && <SpendTab o={q.data} />}
        </div>
      )}
    </div>
  )
}
