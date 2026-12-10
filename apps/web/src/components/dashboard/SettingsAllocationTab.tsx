import { useEffect, useMemo, useState } from 'react'
import { Minus, Plus, RotateCcw, Scale } from 'lucide-react'
import { Button } from '../ui/Button'
import { Skeleton } from '../ui/Skeleton'
import { cn } from '../../lib/cn'
import { allocationTone } from '../../data/allocationTones'
import { companyById } from '../../data/companies'
import {
  equalAllocationPcts,
  normalizeAllocationPcts,
} from '../../functions/syncBucketAllocations'
import { useBook } from '../../providers/BookProvider'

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
  const [focusIndex, setFocusIndex] = useState<number | null>(0)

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
    color: allocationTone(i),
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
  const focused = focusIndex != null ? rows[focusIndex] : null

  return (
    <div className="relative flex h-full min-h-0 flex-1 flex-col overflow-hidden rounded-[12px] border border-border bg-surface">
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 90% 55% at 0% -10%, color-mix(in srgb, var(--brand) 8%, transparent), transparent 52%), radial-gradient(ellipse 55% 40% at 100% 100%, color-mix(in srgb, #0052ff 7%, transparent), transparent 55%)',
        }}
        aria-hidden
      />

      <header className="relative flex shrink-0 flex-wrap items-end justify-between gap-3 border-b border-border/80 px-3 py-3.5 sm:px-5">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-fg-disabled">
              Target weights
            </p>
            <span
              className={cn(
                'rounded-full px-2 py-0.5 font-mono text-[10px] tabular-nums',
                balanced
                  ? 'bg-brand-softest text-brand'
                  : 'bg-surface-sunken text-fg-warning',
              )}
            >
              {sum}% / 100%
            </span>
          </div>
          <h2 className="text-xl font-semibold tracking-tight text-fg sm:text-2xl">
            Portfolio mix
          </h2>
          <p className="max-w-lg text-xs leading-relaxed text-fg-soft">
            How new cash splits across your listen list. Adjust, then save when
            the stack is whole.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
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
      </header>

      <div className="relative flex min-h-0 flex-1 flex-col gap-5 p-3 sm:gap-6 sm:p-5">
        {bookHydrating ? (
          <div
            className="flex flex-1 flex-col gap-5"
            role="status"
            aria-label="Loading allocations"
          >
            <Skeleton className="h-24 w-full rounded-[12px]" />
            <div className="space-y-3">
              {Array.from({ length: 4 }, (_, i) => (
                <Skeleton key={i} className="h-12 w-full rounded-[8px]" />
              ))}
            </div>
          </div>
        ) : empty ? (
          <div className="grid flex-1 place-items-center border border-dashed border-border px-4 py-16 text-center">
            <p className="text-sm text-fg-soft">
              No allocation lines yet — pick listen names in Preferences first.
            </p>
          </div>
        ) : (
          <>
            <section className="space-y-3">
              <div className="flex flex-wrap items-end justify-between gap-2">
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-fg-disabled">
                    Composition
                  </p>
                  {focused && (
                    <p className="mt-1 text-sm text-fg">
                      <span className="font-mono font-medium">
                        {focused.company?.ticker ?? focused.companyId}
                      </span>
                      <span className="text-fg-soft">
                        {' '}
                        · {focused.company?.name}
                      </span>
                      <span
                        className="ml-2 font-mono tabular-nums"
                        style={{ color: focused.color }}
                      >
                        {focused.pct}%
                      </span>
                    </p>
                  )}
                </div>
                <p className="font-mono text-[10px] text-fg-disabled">
                  click a band to focus
                </p>
              </div>

              <div
                className="relative flex h-[4.5rem] overflow-hidden rounded-[14px] bg-surface-sunken/90 shadow-[inset_0_1px_0_color-mix(in_srgb,var(--fg)_5%,transparent)] sm:h-[5.5rem]"
                role="img"
                aria-label={`Allocation stack totaling ${sum} percent`}
              >
                {rows.map((row, i) => {
                  const active = focusIndex === i
                  return (
                    <button
                      key={row.companyId}
                      type="button"
                      disabled={disabled || row.pct <= 0}
                      onClick={() => setFocusIndex(i)}
                      className={cn(
                        'group/seg relative h-full min-w-0 overflow-hidden transition-[width,filter,opacity,transform] duration-300 ease-out',
                        'focus-visible:z-10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-[color-mix(in_srgb,var(--fg)_35%,transparent)]',
                        'active:brightness-110',
                        active
                          ? 'z-[1] opacity-100 brightness-110'
                          : 'opacity-90 hover:opacity-100 hover:brightness-105',
                        row.pct <= 0 && 'pointer-events-none',
                      )}
                      style={{
                        width: `${Math.max(row.pct, 0)}%`,
                        background: row.color,
                        transitionDelay: `${i * 35}ms`,
                      }}
                      title={`${row.company?.ticker ?? row.companyId} ${row.pct}%`}
                    >
                      {row.pct >= 14 && (
                        <span
                          className={cn(
                            'absolute inset-x-2.5 bottom-2.5 truncate font-mono text-[11px] font-medium tracking-wide text-fg/90 transition-opacity',
                            active ? 'opacity-100' : 'opacity-70 group-hover/seg:opacity-90',
                          )}
                        >
                          {row.company?.ticker ?? row.companyId}
                          <span className="ml-1.5 tabular-nums opacity-80">
                            {row.pct}%
                          </span>
                        </span>
                      )}
                    </button>
                  )
                })}
                {sum < 100 && (
                  <div
                    className="relative h-full bg-[repeating-linear-gradient(-45deg,transparent,transparent_5px,color-mix(in_srgb,var(--fg)_5%,transparent)_5px,color-mix(in_srgb,var(--fg)_5%,transparent)_6px)]"
                    style={{ width: `${100 - sum}%` }}
                    aria-hidden
                  >
                    <span className="absolute inset-x-2 bottom-2.5 font-mono text-[10px] text-fg-disabled">
                      open
                    </span>
                  </div>
                )}
              </div>
            </section>

            <ul className="min-h-0 flex-1 space-y-0.5 overflow-y-auto overscroll-contain">
              {rows.map((row, index) => {
                const active = focusIndex === index
                return (
                  <li
                    key={row.companyId}
                    role="button"
                    tabIndex={0}
                    onClick={() => setFocusIndex(index)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        setFocusIndex(index)
                      }
                    }}
                    className={cn(
                      'grid cursor-pointer grid-cols-[minmax(0,9rem)_minmax(0,1fr)_4.5rem] items-center gap-3 rounded-[10px] px-2 py-3 sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)_5rem] sm:gap-5 sm:px-3',
                      'transition-[background,transform] duration-200 ease-out',
                      'hover:bg-[color-mix(in_srgb,var(--fg)_4%,transparent)]',
                      'active:scale-[0.997]',
                      'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color-mix(in_srgb,var(--fg)_30%,transparent)]',
                      active &&
                        'bg-[color-mix(in_srgb,var(--fg)_5.5%,transparent)]',
                    )}
                    onFocusCapture={() => setFocusIndex(index)}
                    onPointerEnter={() => setFocusIndex(index)}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        className={cn(
                          'size-2.5 shrink-0 rounded-full transition-transform duration-200',
                          active && 'scale-125',
                        )}
                        style={{ background: row.color }}
                        aria-hidden
                      />
                      <div className="min-w-0">
                        <p className="truncate font-mono text-[13px] font-medium tracking-tight text-fg">
                          {row.company?.ticker ?? row.companyId}
                        </p>
                        <p className="truncate text-[11px] text-fg-disabled">
                          {row.company?.name ?? row.companyId}
                        </p>
                      </div>
                    </div>

                    <div
                      className="flex min-w-0 items-center gap-1.5"
                      onClick={(e) => e.stopPropagation()}
                      onKeyDown={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        disabled={disabled || row.pct <= 0}
                        onClick={() => nudge(index, -1)}
                        className={cn(
                          'grid size-7 shrink-0 place-items-center rounded-md text-fg-disabled',
                          'transition-colors hover:bg-surface-sunken hover:text-fg',
                          'disabled:opacity-25',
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
                            'h-1.5 w-full cursor-pointer appearance-none rounded-full',
                            '[&::-webkit-slider-thumb]:size-3.5 [&::-webkit-slider-thumb]:appearance-none',
                            '[&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-fg',
                            '[&::-webkit-slider-thumb]:transition-transform [&::-webkit-slider-thumb]:active:scale-110',
                            '[&::-moz-range-thumb]:size-3.5 [&::-moz-range-thumb]:rounded-full',
                            '[&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-fg',
                            'disabled:opacity-50',
                          )}
                          style={{
                            background: `linear-gradient(to right, ${row.color} 0%, ${row.color} ${row.pct}%, color-mix(in srgb, var(--fg) 7%, transparent) ${row.pct}%, color-mix(in srgb, var(--fg) 7%, transparent) 100%)`,
                          }}
                        />
                      </label>
                      <button
                        type="button"
                        disabled={disabled || row.pct >= 100}
                        onClick={() => nudge(index, 1)}
                        className={cn(
                          'grid size-7 shrink-0 place-items-center rounded-md text-fg-disabled',
                          'transition-colors hover:bg-surface-sunken hover:text-fg',
                          'disabled:opacity-25',
                        )}
                        aria-label={`Increase ${row.company?.ticker ?? row.companyId}`}
                      >
                        <Plus className="size-3" />
                      </button>
                    </div>

                    <p
                      className={cn(
                        'justify-self-end font-mono text-2xl tabular-nums tracking-tight sm:text-[1.75rem]',
                        row.pct === 0 && 'text-fg-disabled',
                      )}
                      style={
                        row.pct === 0
                          ? undefined
                          : {
                              color: active
                                ? row.color
                                : 'var(--fg)',
                            }
                      }
                    >
                      {row.pct}
                      <span className="text-sm text-fg-disabled">%</span>
                    </p>
                  </li>
                )
              })}
            </ul>

            <footer className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-3">
              <p
                className={cn(
                  'text-xs',
                  balanced
                    ? dirty
                      ? 'text-brand'
                      : 'text-fg-soft'
                    : 'text-fg-warning',
                )}
              >
                {balanced
                  ? dirty
                    ? 'Unsaved changes — save to sync this wallet'
                    : 'Synced with this wallet'
                  : `Total is ${sum}% — adjust until 100%`}
              </p>
              {connectedAddress && (
                <p className="font-mono text-[10px] text-fg-disabled">
                  {watchedSymbols.length} listen · {bucket.name}
                </p>
              )}
            </footer>
          </>
        )}
      </div>
    </div>
  )
}
