import { useState } from 'react'
import { Lock, LockOpen, Minus, Plus } from 'lucide-react'
import { allocationTone } from '../../data/allocationTones'
import { companyById } from '../../data/companies'
import { rebalancePlanWeights } from '../../functions/rebalancePlanWeights'
import { cn } from '../../lib/cn'

export type PlanMixRow = {
  companyId: string
  pct: number
}

export function PlanAllocationEditor({
  rows,
  disabled,
  locked,
  onLockedChange,
  onChange,
}: {
  rows: PlanMixRow[]
  disabled?: boolean
  locked: boolean[]
  onLockedChange: (index: number) => void
  onChange: (next: number[]) => void
}) {
  const [drafts, setDrafts] = useState<Record<number, string>>({})
  const sum = rows.reduce((total, row) => total + row.pct, 0)
  const pcts = rows.map((row) => row.pct)

  function apply(index: number, value: number) {
    onChange(rebalancePlanWeights(pcts, index, value, locked))
  }

  function commit(index: number) {
    const raw = drafts[index]
    setDrafts((prev) => {
      const next = { ...prev }
      delete next[index]
      return next
    })
    if (raw == null || raw.trim() === '') return
    const parsed = Number(raw)
    if (!Number.isFinite(parsed)) return
    apply(index, parsed)
  }

  if (rows.length === 0) {
    return (
      <p className="rounded-[10px] border border-dashed border-border px-4 py-6 text-center text-sm text-fg-soft">
        Choose stocks for this plan, then set how cash should split.
      </p>
    )
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-fg-soft">
          Move one weight and the others adjust to keep 100%. Lock a row to hold it still.
        </p>
        <span
          className={cn(
            'rounded-full px-2 py-0.5 font-mono text-[10px] tabular-nums',
            sum === 100 ? 'bg-brand-softest text-brand' : 'bg-surface-sunken text-fg-warning',
          )}
        >
          {sum}%
        </span>
      </div>

      <div
        className="flex h-2.5 overflow-hidden rounded-full bg-neutral-tertiary"
        role="img"
        aria-label={`Mix totaling ${sum} percent`}
      >
        {rows.map((row, i) => (
          <div
            key={row.companyId}
            className="h-full min-w-0 transition-[width] duration-300"
            style={{
              width: `${Math.max(row.pct, 0)}%`,
              background: allocationTone(i),
            }}
          />
        ))}
      </div>

      <ul className="space-y-1.5">
        {rows.map((row, index) => {
          const company = companyById(row.companyId)
          const tone = allocationTone(index)
          const isLocked = Boolean(locked[index])
          const shown = drafts[index] ?? String(row.pct)
          return (
            <li
              key={row.companyId}
              className="grid grid-cols-[minmax(0,7.5rem)_minmax(0,1fr)_4.25rem_auto] items-center gap-2 rounded-[10px] bg-surface-sunken/35 px-2 py-2 sm:grid-cols-[minmax(0,10rem)_minmax(0,1fr)_4.5rem_auto] sm:gap-3"
            >
              <div className="flex min-w-0 items-center gap-2">
                <span
                  className="size-2.5 shrink-0 rounded-full"
                  style={{ background: tone }}
                  aria-hidden
                />
                <div className="min-w-0">
                  <p className="truncate font-mono text-[13px] font-medium text-fg">
                    {company?.ticker ?? row.companyId}
                  </p>
                  <p className="truncate text-[11px] text-fg-disabled">
                    {company?.name ?? row.companyId}
                  </p>
                </div>
              </div>

              <div className="flex min-w-0 items-center gap-1">
                <button
                  type="button"
                  disabled={disabled || isLocked || row.pct <= 0}
                  onClick={() => apply(index, row.pct - 1)}
                  className="grid size-7 shrink-0 place-items-center rounded-md text-fg-disabled transition-colors hover:bg-surface hover:text-fg disabled:opacity-25"
                  aria-label={`Decrease ${company?.ticker ?? row.companyId}`}
                >
                  <Minus className="size-3" />
                </button>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={row.pct}
                  disabled={disabled || isLocked}
                  aria-label={`Weight for ${company?.ticker ?? row.companyId}`}
                  onChange={(e) => apply(index, Number(e.target.value))}
                  className={cn(
                    'h-1.5 w-full cursor-pointer appearance-none rounded-full',
                    '[&::-webkit-slider-thumb]:size-3.5 [&::-webkit-slider-thumb]:appearance-none',
                    '[&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-fg',
                    '[&::-moz-range-thumb]:size-3.5 [&::-moz-range-thumb]:rounded-full',
                    '[&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-fg',
                    'disabled:opacity-50',
                  )}
                  style={{
                    background: `linear-gradient(to right, ${tone} 0%, ${tone} ${row.pct}%, color-mix(in srgb, var(--fg) 7%, transparent) ${row.pct}%, color-mix(in srgb, var(--fg) 7%, transparent) 100%)`,
                  }}
                />
                <button
                  type="button"
                  disabled={disabled || isLocked || row.pct >= 100}
                  onClick={() => apply(index, row.pct + 1)}
                  className="grid size-7 shrink-0 place-items-center rounded-md text-fg-disabled transition-colors hover:bg-surface hover:text-fg disabled:opacity-25"
                  aria-label={`Increase ${company?.ticker ?? row.companyId}`}
                >
                  <Plus className="size-3" />
                </button>
              </div>

                <label className="flex items-center justify-end gap-0.5 justify-self-end">
                <span className="sr-only">
                  Percent for {company?.ticker ?? row.companyId}
                </span>
                <input
                  type="text"
                  inputMode="numeric"
                  value={shown}
                  disabled={disabled || isLocked}
                  onChange={(e) =>
                    setDrafts((prev) => ({
                      ...prev,
                      [index]: e.target.value.replace(/[^\d]/g, '').slice(0, 3),
                    }))
                  }
                  onBlur={() => commit(index)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      commit(index)
                    }
                  }}
                  className="h-8 w-12 rounded-[7px] border border-border bg-bg px-1.5 text-right font-mono text-sm tabular-nums text-fg outline-none focus:border-border-strong disabled:opacity-50"
                />
                <span className="text-[10px] text-fg-disabled">%</span>
              </label>

              <button
                type="button"
                disabled={disabled}
                onClick={() => onLockedChange(index)}
                className={cn(
                  'grid size-8 place-items-center rounded-[7px] border transition-colors',
                  isLocked
                    ? 'border-brand/40 bg-brand-softest text-brand'
                    : 'border-border text-fg-disabled hover:text-fg',
                )}
                aria-pressed={isLocked}
                aria-label={
                  isLocked
                    ? `Unlock ${company?.ticker ?? row.companyId}`
                    : `Lock ${company?.ticker ?? row.companyId}`
                }
              >
                {isLocked ? <Lock className="size-3.5" /> : <LockOpen className="size-3.5" />}
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
