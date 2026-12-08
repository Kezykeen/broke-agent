import { useEffect, useMemo, useState } from 'react'
import { Minus, Plus, RotateCcw, Scale } from 'lucide-react'
import { Badge } from '../ui/Badge'
import { Button } from '../ui/Button'
import { Skeleton } from '../ui/Skeleton'
import { LiveDot } from '../shared/LiveDot'
import { cn } from '../../lib/cn'
import { companyById } from '../../data/companies'
import { formatUsdc } from '../../functions/formatMicroUsdc'
import {
  equalAllocationPcts,
  normalizeAllocationPcts,
} from '../../functions/syncBucketAllocations'
import { useBook } from '../../providers/BookProvider'

const STACK_COLORS = [
  'var(--brand)',
  'color-mix(in srgb, var(--brand) 72%, white)',
  'color-mix(in srgb, var(--brand) 48%, #5eead4)',
  'color-mix(in srgb, var(--brand) 36%, #93c5fd)',
  'color-mix(in srgb, var(--brand) 28%, #c4b5fd)',
]

export function SettingsAllocationTab() {
  const {
    bucket,
    watchedSymbols,
    setBucketAllocations,
    busyKey,
    bookHydrating,
    connectedAddress,
  } = useBook()

  const serverPcts = useMemo(
    () => bucket.allocations.map((row) => row.pct),
    [bucket.allocations],
  )

  const [draft, setDraft] = useState<number[]>(serverPcts)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    setDraft(serverPcts)
  }, [serverPcts, bucket.id])

  const sum = draft.reduce((s, p) => s + p, 0)
  const balanced = sum === 100
  const dirty =
    draft.length === serverPcts.length &&
    draft.some((p, i) => p !== serverPcts[i])

  const rows = bucket.allocations.map((row, i) => ({
    ...row,
    pct: draft[i] ?? row.pct,
    company: companyById(row.companyId),
    color: STACK_COLORS[i % STACK_COLORS.length]!,
  }))

  function setAt(index: number, next: number) {
    setDraft((prev) => {
      const copy = [...prev]
      copy[index] = Math.max(0, Math.min(100, Math.round(next)))
      return copy
    })
  }

  function nudge(index: number, delta: number) {
    setAt(index, (draft[index] ?? 0) + delta)
  }

  function equalize() {
    setDraft(equalAllocationPcts(bucket.allocations.length))
  }

  function reset() {
    setDraft(serverPcts)
  }

  async function save() {
    if (!balanced || !dirty) return
    setSaving(true)
    try {
      await setBucketAllocations(normalizeAllocationPcts(draft))
    } catch {
      /* toasted in BookProvider */
    } finally {
      setSaving(false)
    }
  }

  const disabled = saving || busyKey != null || bookHydrating
  const empty = bucket.allocations.length === 0

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col gap-3 lg:flex-row lg:gap-3">
      {/* Summary rail — compact on mobile, side column on desktop */}
      <section className="relative flex shrink-0 flex-col overflow-hidden rounded-[12px] border border-border bg-surface lg:w-[min(100%,280px)] lg:self-stretch">
        <div
          className="pointer-events-none absolute inset-0 opacity-80"
          style={{
            background:
              'radial-gradient(ellipse 80% 60% at 0% 0%, color-mix(in srgb, var(--brand) 16%, transparent), transparent 55%)',
          }}
          aria-hidden
        />
        <div className="relative flex flex-1 flex-col gap-3 p-3 sm:p-3.5">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <LiveDot label="Target weights" />
              <Badge tone={balanced ? 'success' : 'warning'}>
                {sum}% / 100%
              </Badge>
            </div>
            <h2 className="text-base font-semibold tracking-tight text-fg">
              Portfolio mix
            </h2>
            <p className="text-xs text-fg-soft">
              Weights follow your watch list and save with this wallet.
            </p>
          </div>

          {!empty && (
            <>
              <div
                className="flex h-3 overflow-hidden rounded-full bg-neutral-tertiary lg:h-2.5"
                role="img"
                aria-label={`Allocation stack totaling ${sum} percent`}
              >
                {rows.map((row, i) => (
                  <div
                    key={row.companyId}
                    className="h-full transition-[width] duration-500 ease-out first:rounded-l-full last:rounded-r-full"
                    style={{
                      width: `${Math.max(row.pct, 0)}%`,
                      background: row.color,
                      opacity: row.pct <= 0 ? 0 : 1,
                      transitionDelay: `${i * 40}ms`,
                    }}
                    title={`${row.company?.ticker ?? row.companyId} ${row.pct}%`}
                  />
                ))}
              </div>

              <ul className="flex flex-wrap gap-x-3 gap-y-1.5 lg:flex-col lg:flex-1 lg:gap-2">
                {rows.map((row) => (
                  <li
                    key={`legend-${row.companyId}`}
                    className="inline-flex items-center gap-2 font-mono text-[11px] text-fg-soft lg:rounded-[8px] lg:border lg:border-border/70 lg:bg-bg/30 lg:px-2.5 lg:py-2"
                  >
                    <span
                      className="size-2.5 shrink-0 rounded-full"
                      style={{ background: row.color }}
                      aria-hidden
                    />
                    <span className="min-w-0 flex-1 truncate text-fg">
                      {row.company?.ticker ?? row.companyId}
                    </span>
                    <span className="tabular-nums text-fg">{row.pct}%</span>
                  </li>
                ))}
              </ul>
            </>
          )}

          <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-3">
            <p
              className={cn(
                'font-mono text-[10px]',
                balanced ? 'text-brand' : 'text-fg-danger',
              )}
            >
              {empty
                ? 'No lines yet'
                : balanced
                  ? dirty
                    ? 'Ready to save'
                    : 'Synced'
                  : `${sum}% total`}
            </p>
            {connectedAddress && (
              <p className="font-mono text-[10px] text-fg-disabled">
                {watchedSymbols.length} listen · {bucket.name}
              </p>
            )}
          </div>
        </div>
      </section>

      {/* Editor fills remaining space */}
      <section className="flex min-h-0 min-w-0 flex-1 flex-col rounded-[12px] border border-border bg-surface p-3 sm:p-3.5">
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 pb-2">
          <p className="font-mono text-[10px] uppercase tracking-wider text-fg-soft">
            Weight editor
          </p>
          <div className="flex flex-wrap gap-1.5">
            <Button
              size="sm"
              variant="ghost"
              disabled={disabled || empty}
              onClick={equalize}
            >
              <Scale className="size-3.5" aria-hidden />
              Equal
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={disabled || !dirty}
              onClick={reset}
            >
              <RotateCcw className="size-3.5" aria-hidden />
              Reset
            </Button>
            <Button
              size="sm"
              disabled={disabled || !balanced || !dirty}
              onClick={() => void save()}
            >
              {saving ? 'Saving…' : 'Save'}
            </Button>
          </div>
        </div>

        {bookHydrating ? (
          <div
            className="grid flex-1 grid-cols-1 gap-2 p-0.5 sm:grid-cols-2"
            role="status"
            aria-label="Loading allocations"
          >
            {Array.from({ length: 4 }, (_, i) => (
              <div
                key={i}
                className="flex flex-col justify-center rounded-[10px] border border-border bg-surface-sunken/40 px-3 py-2.5"
              >
                <div className="flex items-center gap-2.5">
                  <Skeleton className="size-8 rounded-[8px]" />
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <Skeleton className="h-3.5 w-14" />
                    <Skeleton className="h-2.5 w-24" />
                  </div>
                  <Skeleton className="h-6 w-10" />
                </div>
                <Skeleton className="mt-3 h-1.5 w-full rounded-full" />
              </div>
            ))}
          </div>
        ) : empty ? (
          <div className="grid flex-1 place-items-center rounded-[10px] border border-dashed border-border px-4 py-12 text-center">
            <p className="text-sm text-fg-soft">
              No allocation lines yet — pick listen names in Preferences first.
            </p>
          </div>
        ) : (
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            {/* pt/px give hover border room so top row isn’t clipped */}
            <div className="grid h-full min-h-[12rem] grid-cols-1 gap-2 p-0.5 sm:grid-cols-2 sm:auto-rows-fr">
              {rows.map((row, index) => (
                <article
                  key={row.companyId}
                  className={cn(
                    'flex min-h-0 flex-col justify-center rounded-[10px] border bg-surface-sunken/40 px-3 py-2.5',
                    'transition-[border-color,background,box-shadow] duration-200',
                    'hover:border-brand/45 hover:bg-brand-softest/25 hover:shadow-signal',
                    row.pct > 0 ? 'border-border' : 'border-dashed border-border',
                  )}
                  style={{ transitionDelay: `${Math.min(index, 4) * 20}ms` }}
                >
                  <div className="flex items-center gap-2.5">
                    <span
                      className="grid size-8 shrink-0 place-items-center rounded-[8px] font-mono text-[10px] text-on-brand"
                      style={{ background: row.color }}
                      aria-hidden
                    >
                      {(row.company?.ticker ?? row.companyId).slice(0, 2)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <p className="truncate font-mono text-[12px] text-fg">
                          {row.company?.ticker ?? row.companyId}
                          <span className="ml-1.5 font-sans text-[11px] text-fg-soft">
                            {row.company?.name}
                          </span>
                        </p>
                        <p className="shrink-0 font-mono text-xl tabular-nums tracking-tight text-fg">
                          {row.pct}
                          <span className="text-xs text-fg-soft">%</span>
                        </p>
                      </div>
                      <p className="font-mono text-[9px] text-fg-disabled">
                        cash {formatUsdc(row.cashLeft)} · tok{' '}
                        {formatUsdc(row.tokenHeld, 4)}
                      </p>
                    </div>
                  </div>

                  <div className="mt-3 flex items-center gap-2">
                    <button
                      type="button"
                      disabled={disabled || row.pct <= 0}
                      onClick={() => nudge(index, -1)}
                      className={cn(
                        'grid size-7 shrink-0 place-items-center rounded-[7px] border border-border bg-bg',
                        'text-fg-soft transition-colors hover:border-border-strong hover:text-fg',
                        'disabled:opacity-40',
                      )}
                      aria-label={`Decrease ${row.company?.ticker ?? row.companyId}`}
                    >
                      <Minus className="size-3" />
                    </button>
                    <label className="relative min-w-0 flex-1">
                      <span className="sr-only">
                        Allocation percent for{' '}
                        {row.company?.ticker ?? row.companyId}
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={1}
                        value={row.pct}
                        disabled={disabled}
                        onChange={(e) => setAt(index, Number(e.target.value))}
                        className={cn(
                          'h-1.5 w-full cursor-pointer appearance-none rounded-full bg-neutral-tertiary',
                          '[&::-webkit-slider-thumb]:size-3.5 [&::-webkit-slider-thumb]:appearance-none',
                          '[&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-brand',
                          '[&::-webkit-slider-thumb]:shadow-signal [&::-moz-range-thumb]:size-3.5',
                          '[&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-brand',
                          'disabled:opacity-50',
                        )}
                        style={{
                          background: `linear-gradient(to right, ${row.color} 0%, ${row.color} ${row.pct}%, var(--neutral-tertiary, #1c1f2a) ${row.pct}%, var(--neutral-tertiary, #1c1f2a) 100%)`,
                        }}
                      />
                    </label>
                    <button
                      type="button"
                      disabled={disabled || row.pct >= 100}
                      onClick={() => nudge(index, 1)}
                      className={cn(
                        'grid size-7 shrink-0 place-items-center rounded-[7px] border border-border bg-bg',
                        'text-fg-soft transition-colors hover:border-border-strong hover:text-fg',
                        'disabled:opacity-40',
                      )}
                      aria-label={`Increase ${row.company?.ticker ?? row.companyId}`}
                    >
                      <Plus className="size-3" />
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  )
}
