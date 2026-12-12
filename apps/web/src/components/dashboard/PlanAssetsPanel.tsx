import { useEffect, useMemo, useState } from 'react'
import { Check, RotateCcw, Scale, Search } from 'lucide-react'
import type { Bucket } from '@broke-agent/contracts'
import { Badge } from '../ui/Badge'
import { Button } from '../ui/Button'
import { Card, CardContent, CardHeader, CardTitle } from '../ui/Card'
import { Input } from '../ui/Input'
import { Modal } from '../ui/Modal'
import { PlanAllocationEditor } from './PlanAllocationEditor'
import {
  MAX_WATCHED_SYMBOLS,
  companyById,
  companyIdsForSymbols,
  normalizeWatchedSymbols,
} from '../../data/companies'
import { STOCK_UNIVERSE_SORTED, stockByTicker } from '../../data/stockUniverse'
import {
  heldSymbolsBlockingRemoval,
  suggestPlanWeights,
  symbolsFromAllocations,
} from '../../functions/planSymbols'
import { equalAllocationPcts } from '../../functions/syncBucketAllocations'
import { useBook } from '../../providers/BookProvider'
import { useToast } from '../../providers/ToastProvider'
import { cn } from '../../lib/cn'

export function PlanAssetsPanel({ bucket }: { bucket: Bucket }) {
  const { setPlanAssets, busyKey } = useBook()
  const toast = useToast()
  const savedSymbols = useMemo(
    () => symbolsFromAllocations(bucket.allocations),
    [bucket.allocations],
  )
  const savedPcts = useMemo(
    () => bucket.allocations.map((row) => row.pct),
    [bucket.allocations],
  )

  const [symbols, setSymbols] = useState(savedSymbols)
  const [pcts, setPcts] = useState(savedPcts)
  const [locked, setLocked] = useState<boolean[]>(() => savedSymbols.map(() => false))
  const [query, setQuery] = useState('')
  const [picking, setPicking] = useState(false)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    setSymbols(savedSymbols)
    setPcts(savedPcts)
    setLocked(savedSymbols.map(() => false))
    setPicking(false)
  }, [bucket.id, savedSymbols, savedPcts])

  const closed = bucket.status === 'closed'
  const disabled = closed || saving || busyKey != null
  const selected = useMemo(() => new Set(symbols), [symbols])
  const rows = companyIdsForSymbols(symbols).map((companyId, i) => ({
    companyId,
    pct: pcts[i] ?? 0,
  }))
  const sum = pcts.reduce((total, pct) => total + pct, 0)
  const dirty =
    symbols.join() !== savedSymbols.join() ||
    pcts.length !== savedPcts.length ||
    pcts.some((pct, i) => pct !== savedPcts[i])
  const balanced = symbols.length === 0 || sum === 100

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return STOCK_UNIVERSE_SORTED
    return STOCK_UNIVERSE_SORTED.filter(
      (entry) =>
        entry.ticker.toLowerCase().includes(q) ||
        entry.name.toLowerCase().includes(q) ||
        entry.sector.toLowerCase().includes(q),
    )
  }, [query])

  function applySymbols(next: string[]) {
    const normalized = normalizeWatchedSymbols(next)
    const blocked = heldSymbolsBlockingRemoval(bucket.allocations, normalized)
    if (blocked.length) {
      toast.error(
        `${blocked.join(', ')} still holds shares. Sell first, then remove.`,
        'Plan stocks',
      )
      return
    }
    setSymbols(normalized)
    setPcts(suggestPlanWeights(bucket.allocations, normalized))
    setLocked(normalized.map(() => false))
  }

  function toggle(ticker: string) {
    if (selected.has(ticker)) {
      applySymbols(symbols.filter((symbol) => symbol !== ticker))
      return
    }
    if (symbols.length >= MAX_WATCHED_SYMBOLS) {
      toast.error(
        `A plan can follow up to ${MAX_WATCHED_SYMBOLS} stocks`,
        'Plan stocks',
      )
      return
    }
    applySymbols([...symbols, ticker])
  }

  async function save() {
    if (!dirty || !balanced) return
    setSaving(true)
    try {
      await setPlanAssets(symbols, pcts)
      setPicking(false)
    } catch {
      /* toasted in BookProvider */
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card elevated>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 pb-3">
        <div className="min-w-0">
          <CardTitle>Allocation</CardTitle>
          <p className="mt-0.5 text-sm text-fg-soft">
            Weights stay on a 100% total. Changes wait until you save.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone="neutral" className="normal-case tracking-normal">
            {symbols.length}/{MAX_WATCHED_SYMBOLS}
          </Badge>
          {!closed && (
            <Button
              size="sm"
              variant="outline"
              disabled={disabled}
              onClick={() => setPicking(true)}
            >
              Edit stocks
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <ul className="flex flex-wrap gap-1.5">
          {symbols.length === 0 ? (
            <li className="text-sm text-fg-soft">No stocks on this plan yet.</li>
          ) : (
            symbols.map((symbol) => {
              const meta = stockByTicker(symbol)
              const held = bucket.allocations.find(
                (row) =>
                  (companyById(row.companyId)?.ticker ?? row.companyId) === symbol &&
                  row.tokenHeld > 0n,
              )
              return (
                <li
                  key={symbol}
                  className="inline-flex items-center gap-1.5 rounded-[7px] border border-border bg-surface-sunken/50 px-2 py-1"
                  title={held ? `${symbol} still holds shares` : meta?.name ?? symbol}
                >
                  <span className="font-mono text-[11px] text-fg">{symbol}</span>
                  {meta && (
                    <span className="hidden text-[11px] text-fg-soft sm:inline">
                      {meta.name}
                    </span>
                  )}
                </li>
              )
            })
          )}
        </ul>

        <PlanAllocationEditor
          rows={rows}
          disabled={disabled}
          locked={locked}
          onLockedChange={(index) =>
            setLocked((prev) => {
              const next = rows.map((_, i) => prev[i] ?? false)
              next[index] = !next[index]
              return next
            })
          }
          onChange={setPcts}
        />

        {!closed && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
            <p className={cn('text-xs', balanced ? 'text-fg-soft' : 'text-fg-warning')}>
              {dirty
                ? balanced
                  ? 'Unsaved mix'
                  : `Total is ${sum}% — adjust until 100%`
                : 'Saved on this plan'}
            </p>
            <div className="flex flex-wrap gap-1.5">
              <Button
                size="sm"
                variant="ghost"
                disabled={disabled || rows.length === 0}
                onClick={() => {
                  setPcts(equalAllocationPcts(rows.length))
                  setLocked(rows.map(() => false))
                }}
              >
                <Scale className="size-3.5" aria-hidden />
                Equal
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={disabled || !dirty}
                onClick={() => {
                  setSymbols(savedSymbols)
                  setPcts(savedPcts)
                  setLocked(savedSymbols.map(() => false))
                }}
              >
                <RotateCcw className="size-3.5" aria-hidden />
                Reset
              </Button>
              <Button
                size="sm"
                disabled={disabled || !dirty || !balanced}
                onClick={() => void save()}
              >
                {saving ? 'Saving…' : 'Save mix'}
              </Button>
            </div>
          </div>
        )}
      </CardContent>

      <Modal
        open={picking}
        title="Plan stocks"
        description={`Choose up to ${MAX_WATCHED_SYMBOLS} names. The mix is suggested and saved only when you save the mix.`}
        onClose={() => setPicking(false)}
        size="xl"
      >
        <div className="space-y-3">
          <label className="relative block">
            <span className="sr-only">Search stocks</span>
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-fg-disabled"
              aria-hidden
            />
            <Input
              value={query}
              placeholder="Search ticker, name, or sector"
              className="h-9 pl-8 text-sm"
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <ul className="grid max-h-[min(58vh,520px)] grid-cols-2 gap-2 overflow-y-auto p-0.5 sm:grid-cols-3 lg:grid-cols-4">
            {filtered.map((entry) => {
              const checked = selected.has(entry.ticker)
              const blocked = symbols.length >= MAX_WATCHED_SYMBOLS && !checked
              return (
                <li key={entry.ticker}>
                  <button
                    type="button"
                    disabled={disabled || blocked}
                    onClick={() => toggle(entry.ticker)}
                    className={cn(
                      'flex w-full items-center gap-2 rounded-[8px] border px-2.5 py-2.5 text-left transition-colors',
                      checked
                        ? 'border-brand/45 bg-brand-softest/60'
                        : 'border-border bg-bg/40 hover:border-brand/40',
                      'disabled:opacity-45',
                    )}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block font-mono text-[12px] text-fg">
                        {entry.ticker}
                      </span>
                      <span className="block truncate text-[11px] text-fg-soft">
                        {entry.name}
                      </span>
                    </span>
                    <span
                      className={cn(
                        'grid size-4 shrink-0 place-items-center rounded-[4px] border',
                        checked
                          ? 'border-brand bg-brand text-on-brand'
                          : 'border-border text-transparent',
                      )}
                      aria-hidden
                    >
                      <Check className="size-2.5" strokeWidth={3} />
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
          <div className="flex justify-end border-t border-border pt-3">
            <Button size="sm" onClick={() => setPicking(false)}>
              Done
            </Button>
          </div>
        </div>
      </Modal>
    </Card>
  )
}
