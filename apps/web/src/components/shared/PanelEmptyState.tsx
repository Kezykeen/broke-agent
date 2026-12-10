import type { ReactNode } from 'react'
import { Button } from '../ui/Button'
import { cn } from '../../lib/cn'

export type EmptyVisual =
  | 'ideas'
  | 'research'
  | 'news'
  | 'offline'
  | 'listen'
  | 'trades'
  | 'approvals'

type PanelEmptyStateProps = {
  visual: EmptyVisual
  title: string
  body: string
  /** Short steps shown under the body (layman copy). */
  steps?: string[]
  actionLabel?: string
  onAction?: () => void
  actionBusy?: boolean
  footer?: ReactNode
  className?: string
}

function IdeasVisual() {
  const heights = [38, 62, 48, 78, 55]
  return (
    <div className="flex h-16 items-end justify-center gap-1.5" aria-hidden>
      {heights.map((h, i) => (
        <span
          key={i}
          className="w-2.5 origin-bottom rounded-sm bg-brand/35 empty-bar"
          style={{
            height: `${h}%`,
            animationDelay: `${i * 120}ms`,
          }}
        />
      ))}
    </div>
  )
}

function ResearchVisual() {
  return (
    <div className="relative mx-auto h-16 w-16" aria-hidden>
      <span className="absolute inset-0 rounded-full border border-border" />
      <span className="absolute inset-2 rounded-full border border-dashed border-border-strong/80 empty-ring" />
      <span className="absolute inset-[22px] rounded-full bg-brand/25" />
      <span className="absolute left-1/2 top-1 h-2 w-px -translate-x-1/2 bg-brand/50" />
      <span className="absolute bottom-1 left-1/2 h-2 w-px -translate-x-1/2 bg-brand/40" />
      <span className="absolute left-1 top-1/2 h-px w-2 -translate-y-1/2 bg-brand/40" />
      <span className="absolute right-1 top-1/2 h-px w-2 -translate-y-1/2 bg-brand/40" />
    </div>
  )
}

function NewsVisual() {
  return (
    <div className="mx-auto flex w-full max-w-[200px] flex-col gap-2" aria-hidden>
      {[0, 1, 2].map((i) => (
        <div
          key={i}
          className="flex items-center gap-2 rounded-[8px] border border-border/80 bg-surface-sunken/80 px-2.5 py-2 empty-row"
          style={{ animationDelay: `${i * 140}ms` }}
        >
          <span
            className={cn(
              'size-1.5 shrink-0 rounded-full',
              i === 0 ? 'bg-brand' : 'bg-fg-disabled',
            )}
          />
          <span className="h-1.5 flex-1 rounded-full bg-neutral-tertiary" />
          <span
            className="h-1.5 rounded-full bg-neutral-tertiary"
            style={{ width: `${28 + i * 10}%` }}
          />
        </div>
      ))}
    </div>
  )
}

function OfflineVisual() {
  return (
    <div className="relative mx-auto h-14 w-20" aria-hidden>
      <span className="absolute inset-x-2 top-2 h-8 rounded-[8px] border border-border-strong/70 bg-surface-sunken" />
      <span className="absolute inset-x-5 top-4 h-1 rounded-full bg-fg-danger/50" />
      <span className="absolute inset-x-7 top-7 h-1 rounded-full bg-neutral-tertiary" />
      <span className="absolute bottom-0 left-1/2 h-3 w-px -translate-x-1/2 bg-border-strong" />
      <span className="absolute bottom-0 left-1/2 h-1.5 w-6 -translate-x-1/2 rounded-full border border-border bg-surface" />
    </div>
  )
}

function ListenVisual() {
  return (
    <div className="flex items-end justify-center gap-1 pt-2" aria-hidden>
      {[10, 18, 28, 18, 10].map((h, i) => (
        <span
          key={i}
          className="w-1 rounded-full bg-chain/50 empty-wave"
          style={{ height: h, animationDelay: `${i * 90}ms` }}
        />
      ))}
    </div>
  )
}

function TradesVisual() {
  return (
    <div className="relative mx-auto h-16 w-[11.5rem]" aria-hidden>
      <span className="absolute left-0 right-0 top-1/2 h-px -translate-y-1/2 bg-border" />
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className="absolute top-1/2 size-3 -translate-y-1/2 rounded-full border-2 border-border bg-surface empty-row"
          style={{
            left: `${18 + i * 32}%`,
            animationDelay: `${i * 160}ms`,
          }}
        >
          <span
            className={cn(
              'absolute inset-0.5 rounded-full',
              i === 2 ? 'bg-brand/40' : 'bg-neutral-tertiary',
            )}
          />
        </span>
      ))}
      <span
        className="absolute right-2 top-1/2 flex size-7 -translate-y-1/2 items-center justify-center rounded-[8px] border border-border bg-surface-sunken empty-row"
        style={{ animationDelay: '480ms' }}
      >
        <span className="font-mono text-[10px] text-fg-soft">$</span>
      </span>
    </div>
  )
}

function ApprovalsVisual() {
  return (
    <div className="mx-auto flex w-full max-w-[180px] flex-col gap-2" aria-hidden>
      {[0, 1].map((i) => (
        <div
          key={i}
          className="flex items-center gap-2 rounded-[8px] border border-border/80 bg-surface-sunken/80 px-2.5 py-2.5 empty-row"
          style={{ animationDelay: `${i * 150}ms` }}
        >
          <span className="h-2 flex-1 rounded-full bg-neutral-tertiary" />
          <span className="h-5 w-10 rounded-[6px] border border-dashed border-brand/40 bg-brand/10" />
        </div>
      ))}
    </div>
  )
}

function EmptyArt({ visual }: { visual: EmptyVisual }) {
  switch (visual) {
    case 'ideas':
      return <IdeasVisual />
    case 'research':
      return <ResearchVisual />
    case 'news':
      return <NewsVisual />
    case 'offline':
      return <OfflineVisual />
    case 'listen':
      return <ListenVisual />
    case 'trades':
      return <TradesVisual />
    case 'approvals':
      return <ApprovalsVisual />
  }
}

export function PanelEmptyState({
  visual,
  title,
  body,
  steps,
  actionLabel,
  onAction,
  actionBusy,
  footer,
  className,
}: PanelEmptyStateProps) {
  return (
    <div
      className={cn(
        'relative overflow-hidden rounded-[10px] border border-dashed border-border bg-surface-sunken/40 px-5 py-10 sm:px-8',
        className,
      )}
    >
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.35]"
        style={{
          backgroundImage:
            'radial-gradient(ellipse 70% 55% at 50% 0%, color-mix(in srgb, var(--brand) 18%, transparent), transparent 70%)',
        }}
        aria-hidden
      />
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.12]"
        style={{
          backgroundImage:
            'linear-gradient(to right, transparent 0, transparent calc(50% - 0.5px), var(--border) calc(50% - 0.5px), var(--border) calc(50% + 0.5px), transparent calc(50% + 0.5px)), linear-gradient(to bottom, transparent 0, transparent calc(50% - 0.5px), var(--border) calc(50% - 0.5px), var(--border) calc(50% + 0.5px), transparent calc(50% + 0.5px))',
          backgroundSize: '24px 24px',
          maskImage:
            'radial-gradient(ellipse 80% 70% at 50% 40%, black, transparent)',
        }}
        aria-hidden
      />

      <div className="relative mx-auto flex max-w-md flex-col items-center text-center animate-fade-up">
        <div className="mb-5 w-full">{EmptyArt({ visual })}</div>
        <h3 className="text-base font-semibold tracking-tight text-fg sm:text-lg">
          {title}
        </h3>
        <p className="mt-2 text-sm leading-relaxed text-fg-soft">{body}</p>

        {steps && steps.length > 0 && (
          <ol className="mt-5 w-full space-y-2 text-left">
            {steps.map((step, i) => (
              <li
                key={step}
                className="flex gap-3 rounded-[8px] border border-border/70 bg-surface/60 px-3 py-2.5"
              >
                <span className="font-mono text-[11px] font-medium text-brand">
                  {String(i + 1).padStart(2, '0')}
                </span>
                <span className="text-sm text-fg-soft">{step}</span>
              </li>
            ))}
          </ol>
        )}

        {actionLabel && onAction && (
          <Button
            className="mt-6"
            variant="secondary"
            size="sm"
            onClick={onAction}
            disabled={actionBusy}
          >
            {actionBusy ? 'Refreshing…' : actionLabel}
          </Button>
        )}

        {footer ? <div className="mt-4 w-full">{footer}</div> : null}
      </div>
    </div>
  )
}
