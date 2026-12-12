import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Check, ChevronDown, ExternalLink, X } from 'lucide-react'
import type { DecisionRow } from '@broke-agent/server/types'
import { Badge } from '../ui/Badge'
import { Button } from '../ui/Button'
import { Card, CardContent } from '../ui/Card'
import { Skeleton } from '../ui/Skeleton'
import { PanelEmptyState } from '../shared/PanelEmptyState'
import { useBook } from '../../providers/BookProvider'
import { useDecisions } from '../../hooks/useDecisions'
import { useWalletConfig } from '../../hooks/useWalletConfig'
import { companyById } from '../../data/companies'
import { appPath } from '../../data/dashboardNav'
import { formatUsdc } from '../../functions/formatMicroUsdc'
import {
  DECISION_LINE,
  checkLines,
  outcomeOf,
  whySentence,
} from '../../functions/decisionCopy'
import { humanizeError } from '../../functions/humanizeError'
import { cn } from '../../lib/cn'

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'buy', label: 'Buys' },
  { id: 'sell', label: 'Sells' },
  { id: 'hold', label: 'Holds' },
] as const
type Filter = (typeof FILTERS)[number]['id']

/** A score from -1 to +1: the number, plus a small bar growing left or right from the middle. */
function ScoreCell({ value, lines, label }: { value: number; lines?: boolean; label: string }) {
  const v = Math.max(-1, Math.min(1, value))
  const width = `${Math.abs(v) * 50}%`
  return (
    <div className="flex items-center justify-end gap-2">
      <span
        className={cn(
          'w-11 text-right font-mono text-[12px]',
          lines ? (v >= DECISION_LINE ? 'text-fg-success' : v <= -DECISION_LINE ? 'text-fg-danger' : 'text-fg') : 'text-fg',
        )}
      >
        {v > 0 ? '+' : ''}{v.toFixed(2)}
      </span>
      <span
        className="relative hidden h-1.5 w-14 rounded-full bg-neutral-secondary-medium lg:block"
        role="img"
        aria-label={`${label} ${v.toFixed(2)} on a scale from -1 to +1`}
      >
        <span className="absolute inset-y-0 left-1/2 w-px bg-border-strong" aria-hidden />
        {lines && (
          <>
            <span className="absolute -inset-y-0.5 w-px bg-fg-success" style={{ left: `${50 + DECISION_LINE * 50}%` }} aria-hidden />
            <span className="absolute -inset-y-0.5 w-px bg-fg-danger" style={{ left: `${50 - DECISION_LINE * 50}%` }} aria-hidden />
          </>
        )}
        <span
          className={cn('absolute inset-y-0 rounded-full', v >= 0 ? 'bg-brand' : 'bg-fg-danger')}
          style={v >= 0 ? { left: '50%', width } : { right: '50%', width }}
          aria-hidden
        />
      </span>
    </div>
  )
}

const TH = 'px-2 py-2 sm:px-3 font-mono text-[10px] font-normal uppercase tracking-wider text-fg-soft'
const SUB_TH = 'py-1.5 pr-3 text-left font-mono text-[10px] font-normal uppercase tracking-wider text-fg-disabled'

/** Everything behind one decision, laid out as small tables. */
function DecisionDetail({
  d,
  ticker,
  txHash,
  explorer,
}: {
  d: DecisionRow
  ticker: string
  txHash: string | null
  explorer: string
}) {
  const navigate = useNavigate()
  const outcome = outcomeOf(d)
  const checks = checkLines(d.trace, ticker)
  const scores = [
    { name: 'News', key: 'S', value: d.S, meaning: 'What trusted news said: + good, − bad' },
    { name: 'Research', key: 'R', value: d.R, meaning: 'The price trend and fundamentals' },
    { name: 'Combined', key: 'F', value: d.F, meaning: `Buy above +${DECISION_LINE}, sell below −${DECISION_LINE}, otherwise hold` },
  ]
  return (
    <div className="space-y-4 px-3 pb-4 pt-1">
      <p className="max-w-3xl text-sm leading-relaxed text-fg">{whySentence(d, ticker)}</p>

      <div className="grid gap-4 xl:grid-cols-2">
        <section>
          <h4 className="font-mono text-[10px] uppercase tracking-wider text-fg-soft">Scores</h4>
          <table className="mt-1 w-full text-[13px]">
            <thead>
              <tr>
                <th className={SUB_TH}>Score</th>
                <th className={cn(SUB_TH, 'text-right')}>Value</th>
                <th className={cn(SUB_TH, 'hidden sm:table-cell')}>What it means</th>
              </tr>
            </thead>
            <tbody>
              {scores.map((sc) => (
                <tr key={sc.key} className="border-t border-border">
                  <td className="py-1.5 pr-3 text-fg">
                    {sc.name} <span className="font-mono text-[11px] text-fg-disabled">{sc.key}</span>
                  </td>
                  <td className="py-1.5 pr-3">
                    <ScoreCell value={sc.value} lines={sc.key === 'F'} label={sc.name} />
                  </td>
                  <td className="hidden py-1.5 pr-3 text-fg-soft sm:table-cell">{sc.meaning}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        {checks.length > 0 && (
          <section>
            <h4 className="font-mono text-[10px] uppercase tracking-wider text-fg-soft">Checks</h4>
            <table className="mt-1 w-full text-[13px]">
              <thead>
                <tr>
                  <th className={SUB_TH}>Check</th>
                  <th className={cn(SUB_TH, 'w-28')}>Result</th>
                </tr>
              </thead>
              <tbody>
                {checks.map((c, i) => (
                  <tr key={i} className="border-t border-border">
                    <td className={cn('py-1.5 pr-3', c.ok ? 'text-fg-soft' : 'text-fg')}>{c.text.replace(/^Held: /, '')}</td>
                    <td className="py-1.5 pr-3">
                      {c.ok ? (
                        <span className="inline-flex items-center gap-1 text-fg-success">
                          <Check className="size-3.5" aria-hidden /> Passed
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-fg-danger">
                          <X className="size-3.5" aria-hidden /> Stopped
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}
      </div>

      {d.news.length > 0 && (
        <section>
          <h4 className="font-mono text-[10px] uppercase tracking-wider text-fg-soft">The news behind it</h4>
          <table className="mt-1 w-full text-[13px]">
            <thead>
              <tr>
                <th className={cn(SUB_TH, 'w-24')}>Signal</th>
                <th className={SUB_TH}>What was reported</th>
                <th className={cn(SUB_TH, 'hidden md:table-cell')}>Sources</th>
              </tr>
            </thead>
            <tbody>
              {d.news.map((c) => (
                <tr key={c.id} className="border-t border-border align-top">
                  <td
                    className={cn(
                      'py-1.5 pr-3 font-mono text-[11px]',
                      c.direction > 0 ? 'text-fg-success' : c.direction < 0 ? 'text-fg-danger' : 'text-fg-soft',
                    )}
                  >
                    {c.direction > 0 ? 'Good' : c.direction < 0 ? 'Bad' : 'Neutral'}
                  </td>
                  <td className="py-1.5 pr-3 text-fg">
                    {c.claim}
                    {c.sources.length > 0 && (
                      <span className="mt-0.5 flex flex-wrap gap-x-3 text-[12px] md:hidden">
                        {c.sources.map((src) => (
                          <a key={src.url} href={src.url} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 text-fg-soft underline decoration-dotted underline-offset-4 hover:text-fg">
                            {src.publisher}
                            <ExternalLink className="size-3" aria-hidden />
                          </a>
                        ))}
                      </span>
                    )}
                  </td>
                  <td className="hidden py-1.5 pr-3 md:table-cell">
                    <span className="flex flex-wrap gap-x-3 gap-y-1 text-[12px]">
                      {c.sources.map((src) => (
                        <a key={src.url} href={src.url} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 text-fg-soft underline decoration-dotted underline-offset-4 hover:text-fg">
                          {src.publisher}
                          <ExternalLink className="size-3" aria-hidden />
                        </a>
                      ))}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
        <p className="text-[13px] text-fg-soft">
          <span className="font-medium text-fg">What happened next: </span>
          {outcome.detail}
          {txHash && (
            <>
              {' '}
              <a
                href={`${explorer}/tx/${txHash}`}
                target="_blank"
                rel="noreferrer noopener"
                className="inline-flex items-center gap-1 underline decoration-dotted underline-offset-4 hover:text-fg"
              >
                View on Basescan <ExternalLink className="size-3" aria-hidden />
              </a>
            </>
          )}
        </p>
        {outcome.label === 'Suggested' && (
          <Button size="sm" variant="outline" onClick={() => navigate(appPath('approvals'))}>
            Open Approvals
          </Button>
        )}
        {outcome.label === 'Failed' && (
          <Button size="sm" variant="outline" onClick={() => navigate(appPath('approvals'))}>
            Retry in Approvals
          </Button>
        )}
      </div>
    </div>
  )
}

/** One decision as a table row; clicking it opens the detail underneath. */
function DecisionRowView({
  d,
  open,
  focused,
  onToggle,
  txHash,
  explorer,
}: {
  d: DecisionRow
  open: boolean
  focused: boolean
  onToggle: () => void
  txHash: string | null
  explorer: string
}) {
  const company = companyById(d.companyId)
  const ticker = company?.ticker ?? d.companyId.toUpperCase()
  const outcome = outcomeOf(d)
  const amount = d.intent?.usdcAmount ? formatUsdc(BigInt(d.intent.usdcAmount)) : null
  const date = new Date(d.asOf)
  const day = date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
  const time = date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
  const detailId = `decision-detail-${d.id}`
  // For a hold, the check that stopped it, in a few words.
  const stop = d.action === 'hold' ? checkLines(d.trace, ticker).find((c) => !c.ok) : undefined
  const heldBecause = stop ? stop.text.replace(/^Held: /, '').replace(/^./, (ch) => ch.toUpperCase()) : null
  return (
    <>
      <tr
        id={d.intent ? `decision-${d.intent.key}` : undefined}
        onClick={onToggle}
        className={cn(
          'cursor-pointer border-t border-border transition-colors hover:bg-surface-sunken/60',
          open && 'bg-surface-sunken/40',
          focused && 'bg-brand-softest/40 outline outline-1 -outline-offset-1 outline-brand/50',
        )}
      >
        <td className="hidden px-2 py-2.5 align-top sm:px-3 sm:table-cell">
          <span className="block font-mono text-[12px] text-fg">{day}</span>
          <span className="block font-mono text-[11px] text-fg-disabled">{time}</span>
        </td>
        <td className="px-2 py-2.5 align-top sm:px-3">
          <span className="font-mono text-sm font-medium text-fg">{ticker}</span>
          {company && <span className="ml-2 hidden text-[12px] text-fg-soft md:inline">{company.name}</span>}
          <span className="block text-[11px] text-fg-disabled">
            {d.planName}
            <span className="sm:hidden"> · {day}</span>
          </span>
        </td>
        <td className="px-2 py-2.5 align-top sm:px-3">
          <span
            className={cn(
              'font-mono text-[12px] uppercase',
              d.action === 'buy' ? 'text-fg-success' : d.action === 'sell' ? 'text-fg-danger' : 'text-fg-soft',
            )}
          >
            {d.action === 'buy' ? 'Buy' : d.action === 'sell' ? 'Sell' : 'Hold'}
          </span>
          {amount && d.action === 'buy' && <span className="block font-mono text-[11px] text-fg-soft">${amount}</span>}
        </td>
        <td className="hidden px-2 py-2.5 align-top sm:px-3 md:table-cell"><ScoreCell value={d.S} label="News" /></td>
        <td className="hidden px-2 py-2.5 align-top sm:px-3 md:table-cell"><ScoreCell value={d.R} label="Research" /></td>
        <td className="px-2 py-2.5 align-top sm:px-3"><ScoreCell value={d.F} lines label="Combined" /></td>
        <td className="px-2 py-2.5 align-top sm:px-3">
          <Badge tone={outcome.tone} className="normal-case tracking-normal">{outcome.label}</Badge>
          {heldBecause && (
            <span className="mt-1 hidden max-w-[16rem] text-[11px] leading-snug text-fg-soft sm:block">{heldBecause}</span>
          )}
        </td>
        <td className="w-8 py-2.5 pl-0 pr-1 align-top sm:px-2">
          <button
            type="button"
            aria-expanded={open}
            aria-controls={detailId}
            aria-label={open ? `Hide details for ${ticker}` : `Show details for ${ticker}`}
            onClick={(e) => {
              e.stopPropagation()
              onToggle()
            }}
            className="grid size-6 place-items-center rounded-[6px] text-fg-soft hover:text-fg"
          >
            <ChevronDown className={cn('size-4 transition-transform', open && 'rotate-180')} aria-hidden />
          </button>
        </td>
      </tr>
      {open && (
        <tr id={detailId} className={cn(focused && 'bg-brand-softest/20')}>
          <td colSpan={8} className="p-0">
            <DecisionDetail d={d} ticker={ticker} txHash={txHash} explorer={explorer} />
          </td>
        </tr>
      )}
    </>
  )
}

/** Every buy, sell and hold for the user's plans, explained in plain words. */
export function DecisionsPanel() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const focusKey = params.get('intent')
  const { userId, authHeaders, bookHydrating, trades } = useBook()
  const network = useWalletConfig().data?.network
  const explorer = network === 'base-sepolia' ? 'https://sepolia.basescan.org' : 'https://basescan.org'
  const q = useDecisions(userId, authHeaders, Boolean(userId && userId !== 'anon' && !bookHydrating))
  const [filter, setFilter] = useState<Filter>('all')
  // Rows opened to show their detail; the one linked from Approvals opens itself.
  const [openIds, setOpenIds] = useState<Set<string>>(new Set())
  const toggle = (id: string) =>
    setOpenIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  const txByIntent = useMemo(() => {
    const m = new Map<string, string>()
    for (const t of trades) {
      if (t.intentKey && /^0x[0-9a-f]{64}$/i.test(t.txHash)) m.set(t.intentKey, t.txHash)
    }
    return m
  }, [trades])

  const all = q.data ?? []
  const shown = filter === 'all' ? all : all.filter((d) => d.action === filter)
  const counts = useMemo(() => ({
    all: all.length,
    buy: all.filter((d) => d.action === 'buy').length,
    sell: all.filter((d) => d.action === 'sell').length,
    hold: all.filter((d) => d.action === 'hold').length,
  }), [all])

  // Arriving from an Approvals "Why?" link: scroll to that decision.
  useEffect(() => {
    if (!focusKey || !q.data) return
    const row = q.data.find((d) => d.intent?.key === focusKey)
    if (row) setOpenIds((prev) => new Set(prev).add(row.id))
    requestAnimationFrame(() =>
      document.getElementById(`decision-${focusKey}`)?.scrollIntoView({ block: 'start', behavior: 'smooth' }),
    )
  }, [focusKey, q.data])

  return (
    <div className="space-y-4 animate-fade-in">
      <p className="max-w-2xl text-sm text-fg-soft">
        Every time the agent checks a stock in your plans, it decides to buy, sell or hold. Each row
        is one decision; click it to see the news it read, the scores and each safety check.
      </p>

      <div role="tablist" aria-label="Filter decisions" className="flex flex-wrap gap-1.5">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            role="tab"
            aria-selected={filter === f.id}
            onClick={() => setFilter(f.id)}
            className={cn(
              'rounded-full border px-3 py-1 text-[13px] transition-colors',
              filter === f.id ? 'border-brand/40 bg-brand-soft text-brand' : 'border-border text-fg-soft hover:text-fg',
            )}
          >
            {f.label} <span className="font-mono text-[11px] opacity-70">{counts[f.id]}</span>
          </button>
        ))}
      </div>

      {q.isError ? (
        <Card>
          <CardContent className="space-y-3 py-6">
            <p className="text-sm text-fg">We couldn't load your decisions.</p>
            <p className="text-[13px] text-fg-soft">{humanizeError(q.error, 'Please try again in a moment.')}</p>
            <Button size="sm" variant="outline" onClick={() => void q.refetch()}>Try again</Button>
          </CardContent>
        </Card>
      ) : !q.data ? (
        <div className="space-y-3">
          {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-12 w-full rounded-[8px]" />)}
        </div>
      ) : shown.length === 0 ? (
        <Card>
          <CardContent className="pt-5">
            <PanelEmptyState
              visual="ideas"
              title={all.length ? 'Nothing in this filter' : 'No decisions yet'}
              body={
                all.length
                  ? 'Try another filter to see the rest.'
                  : 'The agent checks the stocks in your plans during market hours. Each check shows up here, holds included.'
              }
              actionLabel={all.length ? undefined : 'Open Plans'}
              onAction={all.length ? undefined : () => navigate(appPath('plans'))}
            />
          </CardContent>
        </Card>
      ) : (
        <Card data-tour="decisions" className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-surface-sunken/40">
                <tr>
                  <th className={cn(TH, 'hidden sm:table-cell')}>When</th>
                  <th className={TH}>Stock</th>
                  <th className={TH}>Decision</th>
                  <th className={cn(TH, 'hidden text-right md:table-cell')} title="What trusted news said, from −1 to +1">News</th>
                  <th className={cn(TH, 'hidden text-right md:table-cell')} title="Price trend and fundamentals, from −1 to +1">Research</th>
                  <th className={cn(TH, 'text-right')} title={`Buy above +${DECISION_LINE}, sell below −${DECISION_LINE}`}>Combined</th>
                  <th className={TH}>Result</th>
                  <th className="w-8" aria-label="Details" />
                </tr>
              </thead>
              <tbody>
                {shown.map((d) => (
                  <DecisionRowView
                    key={d.id}
                    d={d}
                    open={openIds.has(d.id)}
                    onToggle={() => toggle(d.id)}
                    focused={Boolean(focusKey && d.intent?.key === focusKey)}
                    txHash={(d.intent && (txByIntent.get(d.intent.key) ?? d.intent.trace.find((t) => t.startsWith('tx:swap '))?.slice(8))) || null}
                    explorer={explorer}
                  />
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  )
}
