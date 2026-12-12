import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Check, ExternalLink, X } from 'lucide-react'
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

/** A score from -1 to +1 as a bar growing left (negative) or right (positive) from the middle. */
function ScoreBar({ label, hint, value, lines }: { label: string; hint: string; value: number; lines?: boolean }) {
  const v = Math.max(-1, Math.min(1, value))
  const width = `${Math.abs(v) * 50}%`
  return (
    <div data-tour="decisions">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-[12px] text-fg-soft">
          {label} <span className="text-fg-disabled">· {hint}</span>
        </p>
        <p className="font-mono text-[12px] text-fg">{v > 0 ? '+' : ''}{v.toFixed(2)}</p>
      </div>
      <div className="relative mt-1 h-2 rounded-full bg-neutral-secondary-medium" role="img" aria-label={`${label} ${v.toFixed(2)} on a scale from -1 to +1`}>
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
      </div>
    </div>
  )
}

function DecisionCard({
  d,
  focused,
  txHash,
  explorer,
}: {
  d: DecisionRow
  focused: boolean
  txHash: string | null
  explorer: string
}) {
  const navigate = useNavigate()
  const company = companyById(d.companyId)
  const ticker = company?.ticker ?? d.companyId.toUpperCase()
  const outcome = outcomeOf(d)
  const checks = checkLines(d.trace, ticker)
  const amount = d.intent?.usdcAmount ? formatUsdc(BigInt(d.intent.usdcAmount)) : null
  const title =
    d.action === 'hold'
      ? `Held ${ticker}`
      : `${d.action === 'buy' ? 'Buy' : 'Sell'}${amount && d.action === 'buy' ? ` $${amount}` : ''} of ${ticker}`
  const when = new Date(d.asOf).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })

  return (
    <li id={d.intent ? `decision-${d.intent.key}` : undefined}>
      <Card className={cn(focused && 'border-brand/60 shadow-glow')}>
        <CardContent className="space-y-4 pt-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-base font-semibold text-fg">
                {title}
                {company && <span className="ml-2 text-sm font-normal text-fg-soft">{company.name}</span>}
              </p>
              <p className="mt-0.5 font-mono text-[11px] text-fg-disabled">{when} · {d.planName}</p>
            </div>
            <Badge tone={outcome.tone} className="normal-case tracking-normal">{outcome.label}</Badge>
          </div>

          <p className="text-sm leading-relaxed text-fg">{whySentence(d, ticker)}</p>

          <div className="grid gap-3 sm:grid-cols-3">
            <ScoreBar label="News" hint="S" value={d.S} />
            <ScoreBar label="Research" hint="R" value={d.R} />
            <ScoreBar label="Combined" hint={`F · buy above +${DECISION_LINE}, sell below -${DECISION_LINE}`} value={d.F} lines />
          </div>

          {d.news.length > 0 && (
            <div>
              <p className="font-mono text-[10px] uppercase tracking-wider text-fg-soft">The news behind it</p>
              <ul className="mt-2 space-y-2">
                {d.news.map((c) => (
                  <li key={c.id} className="rounded-[8px] border border-border bg-surface-sunken/50 px-3 py-2">
                    <p className="text-sm text-fg">
                      <span className={cn('mr-1.5 font-mono text-[11px]', c.direction > 0 ? 'text-fg-success' : c.direction < 0 ? 'text-fg-danger' : 'text-fg-soft')}>
                        {c.direction > 0 ? 'Good news' : c.direction < 0 ? 'Bad news' : 'Neutral'}
                      </span>
                      {c.claim}
                    </p>
                    {c.sources.length > 0 && (
                      <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[12px]">
                        {c.sources.map((s) => (
                          <a
                            key={s.url}
                            href={s.url}
                            target="_blank"
                            rel="noreferrer noopener"
                            className="inline-flex items-center gap-1 text-fg-soft underline decoration-dotted underline-offset-4 hover:text-fg"
                          >
                            {s.publisher}
                            <ExternalLink className="size-3" aria-hidden />
                          </a>
                        ))}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {checks.length > 0 && (
            <div>
              <p className="font-mono text-[10px] uppercase tracking-wider text-fg-soft">The checks</p>
              <ul className="mt-2 grid gap-1.5 sm:grid-cols-2">
                {checks.map((c, i) => (
                  <li key={i} className="flex items-start gap-2 text-[13px]">
                    {c.ok ? (
                      <Check className="mt-0.5 size-3.5 shrink-0 text-fg-success" aria-label="Passed" />
                    ) : (
                      <X className="mt-0.5 size-3.5 shrink-0 text-fg-danger" aria-label="Stopped here" />
                    )}
                    <span className={c.ok ? 'text-fg-soft' : 'text-fg'}>{c.text}</span>
                  </li>
                ))}
              </ul>
            </div>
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
        </CardContent>
      </Card>
    </li>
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
    document.getElementById(`decision-${focusKey}`)?.scrollIntoView({ block: 'start', behavior: 'smooth' })
  }, [focusKey, q.data])

  return (
    <div className="space-y-4 animate-fade-in">
      <p className="max-w-2xl text-sm text-fg-soft">
        Every time the agent checks a stock in your plans, it decides to buy, sell or hold. Here is
        why, in plain words: the news it read, the research score, and each safety check.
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
          {Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-48 w-full rounded-[10px]" />)}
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
        <ul className="space-y-3">
          {shown.map((d) => (
            <DecisionCard
              key={d.id}
              d={d}
              focused={Boolean(focusKey && d.intent?.key === focusKey)}
              txHash={(d.intent && (txByIntent.get(d.intent.key) ?? d.intent.trace.find((t) => t.startsWith('tx:swap '))?.slice(8))) || null}
              explorer={explorer}
            />
          ))}
        </ul>
      )}
    </div>
  )
}
