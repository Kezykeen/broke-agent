import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Check, Radio, Search, Star, X } from 'lucide-react'
import { Badge } from '../ui/Badge'
import { Button } from '../ui/Button'
import { Input } from '../ui/Input'
import { Skeleton } from '../ui/Skeleton'
import { LiveDot } from '../shared/LiveDot'
import { cn } from '../../lib/cn'
import {
  MAX_WATCHED_SYMBOLS,
  normalizeWatchedSymbols,
} from '../../data/companies'
import {
  STOCK_SECTORS,
  STOCK_UNIVERSE,
  STOCK_UNIVERSE_SORTED,
  stockByTicker,
} from '../../data/stockUniverse'
import { useBook } from '../../providers/BookProvider'
import { useToast } from '../../providers/ToastProvider'

/** Filter chip that shows only the highlighted names. */
const FEATURED = 'Featured'

export function SettingsListenTab() {
  const [, setParams] = useSearchParams()
  const {
    watchedSymbols,
    setWatchedSymbols,
    busyKey,
    connectedAddress,
    bookHydrating,
  } = useBook()
  const toast = useToast()
  const [query, setQuery] = useState('')
  const [sector, setSector] = useState('All')
  const [saving, setSaving] = useState(false)

  const watchedSet = useMemo(() => new Set(watchedSymbols), [watchedSymbols])
  const atCap = watchedSymbols.length >= MAX_WATCHED_SYMBOLS

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return STOCK_UNIVERSE_SORTED.filter((entry) => {
      if (sector === FEATURED) {
        if (!entry.featured) return false
      } else if (sector !== 'All' && entry.sector !== sector) return false
      if (!q) return true
      return (
        entry.ticker.toLowerCase().includes(q) ||
        entry.name.toLowerCase().includes(q) ||
        entry.sector.toLowerCase().includes(q)
      )
    })
  }, [query, sector])

  async function persist(next: string[]) {
    const normalized = normalizeWatchedSymbols(next)
    if (normalized.length === 0) {
      toast.error('Keep at least one stock on your watch list', 'Watch list')
      return
    }
    setSaving(true)
    try {
      await setWatchedSymbols(normalized)
    } catch {
      /* toasted in BookProvider */
    } finally {
      setSaving(false)
    }
  }

  function toggle(ticker: string) {
    if (watchedSet.has(ticker)) {
      void persist(watchedSymbols.filter((s) => s !== ticker))
      return
    }
    if (atCap) {
      toast.error(
        `Watch list is capped at ${MAX_WATCHED_SYMBOLS} stocks`,
        'Watch list',
      )
      return
    }
    void persist([...watchedSymbols, ticker])
  }

  const disabled = saving || busyKey != null || bookHydrating
  const filtersActive = query !== '' || sector !== 'All'
  // Remount grid on filter change so enter animations replay
  const listMotionKey = `${sector}::${query.trim().toLowerCase()}`

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col gap-3">
      <section className="relative shrink-0 overflow-hidden rounded-[12px] border border-border bg-surface">
        <div
          className="pointer-events-none absolute inset-0 opacity-60"
          style={{
            background:
              'radial-gradient(ellipse 80% 60% at 0% 0%, color-mix(in srgb, var(--brand) 14%, transparent), transparent 55%)',
          }}
          aria-hidden
        />
        <div className="relative space-y-3 p-3 sm:p-3.5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <LiveDot label="Listen universe" />
                <Badge tone="neutral">{STOCK_UNIVERSE.length}</Badge>
                <Badge tone={atCap ? 'warning' : 'brand'}>
                  Max {MAX_WATCHED_SYMBOLS}
                </Badge>
              </div>
              <h2 className="text-base font-semibold tracking-tight text-fg sm:text-lg">
                What the agent hears
              </h2>
              <p className="max-w-xl text-xs text-fg-soft sm:text-sm">
                Quotes, charts, and allocations follow this list — up to{' '}
                {MAX_WATCHED_SYMBOLS}.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setParams((p) => { p.set('tour', '1'); return p })}
              >
                Replay the tour
              </Button>
              {connectedAddress && (
                <p className="rounded-[7px] border border-border bg-surface-sunken/80 px-2.5 py-1.5 font-mono text-[10px] text-fg-soft">
                  {connectedAddress.slice(0, 6)}…{connectedAddress.slice(-4)}
                </p>
              )}
            </div>
          </div>

          <dl className="grid grid-cols-3 gap-2">
            {[
              {
                label: 'Watching',
                value: bookHydrating ? (
                  '—'
                ) : (
                  <>
                    {watchedSymbols.length}
                    <span className="text-xs text-fg-disabled">
                      /{MAX_WATCHED_SYMBOLS}
                    </span>
                  </>
                ),
              },
              { label: 'Universe', value: STOCK_UNIVERSE.length },
              {
                label: 'Slots left',
                value: bookHydrating
                  ? '—'
                  : Math.max(0, MAX_WATCHED_SYMBOLS - watchedSymbols.length),
                brand: true,
              },
            ].map((stat) => (
              <div
                key={stat.label}
                className="rounded-[8px] border border-border bg-bg/40 px-2.5 py-1.5"
              >
                <dt className="font-mono text-[9px] uppercase tracking-wider text-fg-soft">
                  {stat.label}
                </dt>
                <dd
                  className={cn(
                    'mt-0.5 font-mono text-lg tabular-nums sm:text-xl',
                    stat.brand ? 'text-brand' : 'text-fg',
                  )}
                >
                  {stat.value}
                </dd>
              </div>
            ))}
          </dl>

          {bookHydrating ? (
            <div className="flex flex-wrap gap-1.5" aria-hidden>
              {[0, 1, 2].map((i) => (
                <span
                  key={i}
                  className="h-7 w-16 animate-pulse rounded-[7px] bg-surface-sunken"
                />
              ))}
            </div>
          ) : (
            watchedSymbols.length > 0 && (
              <ul className="flex flex-wrap gap-1.5">
                {watchedSymbols.map((symbol, i) => {
                  const meta = stockByTicker(symbol)
                  return (
                    <li
                      key={symbol}
                      className="animate-fade-up"
                      style={{ animationDelay: `${Math.min(i, 8) * 30}ms` }}
                    >
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() => toggle(symbol)}
                        className={cn(
                          'group inline-flex items-center gap-1.5 rounded-[7px] border border-brand/35 bg-brand-softest px-2 py-1',
                          'transition-[border-color,background,transform] duration-150',
                          'hover:border-danger/50 hover:bg-transparent disabled:opacity-50',
                        )}
                        title={`Stop listening to ${symbol}`}
                      >
                        <Radio
                          className="size-2.5 text-brand transition-colors group-hover:text-danger"
                          aria-hidden
                        />
                        <span className="font-mono text-[11px] text-fg">
                          {symbol}
                        </span>
                        {meta && (
                          <span className="hidden text-[11px] text-fg-soft lg:inline">
                            {meta.name}
                          </span>
                        )}
                        <X
                          className="size-2.5 text-fg-disabled transition-colors group-hover:text-danger"
                          aria-hidden
                        />
                      </button>
                    </li>
                  )
                })}
              </ul>
            )
          )}
        </div>
      </section>

      <section className="flex min-h-0 flex-1 flex-col gap-2 overflow-hidden rounded-[12px] border border-border bg-surface p-3 sm:p-3.5">
        <div className="flex shrink-0 flex-col gap-2 lg:flex-row lg:items-center">
          <label className="relative min-w-0 flex-1">
            <span className="sr-only">Search universe</span>
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-fg-disabled"
              aria-hidden
            />
            <Input
              value={query}
              disabled={bookHydrating}
              placeholder="Search ticker, name, or sector"
              className="h-9 pl-8 text-sm"
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          {filtersActive && (
            <Button
              size="sm"
              variant="ghost"
              disabled={disabled}
              onClick={() => {
                setQuery('')
                setSector('All')
              }}
            >
              Clear filters
            </Button>
          )}
        </div>

        <div
          className="flex shrink-0 gap-1.5 overflow-x-auto pb-0.5 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          role="tablist"
          aria-label="Filter by sector"
        >
          {['All', FEATURED, ...STOCK_SECTORS].map((s) => {
            const active = sector === s
            return (
              <button
                key={s}
                type="button"
                role="tab"
                aria-selected={active}
                disabled={bookHydrating}
                onClick={() => setSector(s)}
                className={cn(
                  'shrink-0 rounded-[7px] border px-2.5 py-1 font-mono text-[10px] uppercase tracking-wider transition-colors duration-150',
                  active
                    ? 'border-brand/50 bg-brand-softest text-brand'
                    : 'border-border bg-surface-sunken text-fg-soft hover:border-border-strong hover:text-fg',
                  'disabled:opacity-50',
                )}
              >
                {s === FEATURED && (
                  <Star className="mr-1 inline size-2.5 -translate-y-px fill-current" aria-hidden />
                )}
                {s}
              </button>
            )
          })}
        </div>

        <div className="shrink-0">
          {bookHydrating ? (
            <Skeleton className="h-2.5 w-36" aria-label="Loading watch list" />
          ) : (
            <p className="font-mono text-[10px] text-fg-disabled">
              Showing {filtered.length} of {STOCK_UNIVERSE.length}
            </p>
          )}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {/* p-0.5 keeps top-row hover border/glow from clipping under overflow */}
          <ul
            key={listMotionKey}
            className="grid grid-cols-2 gap-1.5 p-0.5 sm:grid-cols-3 xl:grid-cols-4"
          >
            {filtered.map((entry, index) => {
              const checked = !bookHydrating && watchedSet.has(entry.ticker)
              const blocked = atCap && !checked
              const stagger = bookHydrating ? 0 : Math.min(index, 23)
              return (
                <li
                  key={entry.ticker}
                  className={
                    bookHydrating
                      ? undefined
                      : 'animate-stock-card-in motion-reduce:animate-none'
                  }
                  style={
                    bookHydrating
                      ? undefined
                      : { animationDelay: `${stagger * 22}ms` }
                  }
                >
                  <button
                    type="button"
                    disabled={disabled || blocked}
                    onClick={() => toggle(entry.ticker)}
                    className={cn(
                      'flex w-full items-center gap-2 rounded-[8px] border px-2 py-1.5 text-left',
                      'transition-[border-color,background,box-shadow] duration-150',
                      'disabled:opacity-45',
                      checked
                        ? 'border-brand/45 bg-brand-softest/60 shadow-signal'
                        : entry.featured
                          ? 'border-brand/25 bg-brand-softest/15 hover:border-brand/40 hover:bg-brand-softest/25 hover:shadow-signal'
                          : 'border-border bg-surface-sunken/40 hover:border-brand/40 hover:bg-brand-softest/20 hover:shadow-signal',
                    )}
                  >
                    <span
                      className={cn(
                        'grid size-7 shrink-0 place-items-center rounded-[6px] font-mono text-[10px] transition-colors duration-150',
                        checked
                          ? 'bg-brand text-on-brand'
                          : 'bg-bg text-fg-soft',
                      )}
                      aria-hidden
                    >
                      {entry.ticker.slice(0, 2)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline gap-1.5">
                        <span className="font-mono text-[12px] text-fg">
                          {entry.ticker}
                        </span>
                        <span className="truncate text-[11px] text-fg-soft">
                          {entry.name}
                        </span>
                      </span>
                      <span className="mt-0.5 flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-wider text-fg-disabled">
                        {entry.featured && (
                          <span className="inline-flex items-center gap-0.5 text-brand">
                            <Star className="size-2.5 fill-current" aria-hidden />
                            Featured
                          </span>
                        )}
                        <span className="truncate">{entry.sector}</span>
                      </span>
                    </span>
                    <span
                      className={cn(
                        'grid size-4 shrink-0 place-items-center rounded-[4px] border transition-colors duration-150',
                        checked
                          ? 'border-brand bg-brand text-on-brand'
                          : 'border-border bg-bg text-transparent',
                      )}
                      aria-hidden
                    >
                      <Check className="size-2.5" strokeWidth={3} />
                    </span>
                    <span className="sr-only">
                      {entry.featured ? 'Featured. ' : ''}
                      {checked
                        ? 'Selected'
                        : blocked
                          ? 'At cap'
                          : 'Not selected'}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>

          {filtered.length === 0 && (
            <div
              key={`empty-${listMotionKey}`}
              className="animate-stock-card-in rounded-[10px] border border-dashed border-border px-4 py-10 text-center motion-reduce:animate-none"
            >
              <p className="text-sm text-fg-soft">No names match that filter.</p>
              <Button
                size="sm"
                variant="secondary"
                className="mt-3"
                onClick={() => {
                  setQuery('')
                  setSector('All')
                }}
              >
                Reset filters
              </Button>
            </div>
          )}
        </div>
      </section>
    </div>
  )
}
