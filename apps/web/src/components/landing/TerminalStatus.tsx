import { shellTypingCharDelay, shellTypingLinePause } from '../../functions/typingDelay'
import { useInView } from '../../hooks/useInView'
import { useTypewriterSequence } from '../../hooks/useTypewriterSequence'
import { cn } from '../../lib/cn'

type TerminalRow =
  | { id: string; kind: 'cmd'; text: string }
  | { id: string; kind: 'kv'; label: string; value: string; gap?: boolean }
  | { id: string; kind: 'ok'; text: string; gap?: boolean }

const rows: TerminalRow[] = [
  { id: 'cmd', kind: 'cmd', text: '$ broke-agent status' },
  { id: 'network', kind: 'kv', label: 'network', value: 'Base', gap: true },
  { id: 'plan', kind: 'kv', label: 'your plan', value: 'active' },
  { id: 'spend', kind: 'kv', label: 'auto-spend', value: 'off until approved' },
  { id: 'data', kind: 'kv', label: 'data costs', value: 'visible' },
  { id: 'ok', kind: 'ok', text: 'ok · waiting for you', gap: true },
]

function toPlain(row: TerminalRow) {
  if (row.kind === 'kv') {
    const dots = '.'.repeat(Math.max(3, 16 - row.label.length))
    return `${row.label} ${dots} ${row.value}`
  }
  return row.text
}

const plainLines = rows.map(toPlain)

function Cursor() {
  return (
    <span
      className="cursor-blink ml-0.5 inline-block h-[0.85em] w-[0.4em] translate-y-[0.08em] bg-brand align-baseline"
      aria-hidden
    />
  )
}

function TypedRow({
  row,
  typed,
  showCursor,
}: {
  row: TerminalRow
  typed: string
  showCursor: boolean
}) {
  if (row.kind === 'cmd') {
    const prompt = typed.startsWith('$')
    return (
      <p className="min-h-5 text-[12px] leading-5">
        {prompt && <span className="text-brand">$</span>}
        <span className="text-brand/90">{prompt ? typed.slice(1) : typed}</span>
        {showCursor && <Cursor />}
      </p>
    )
  }

  if (row.kind === 'ok') {
    return (
      <p className="min-h-5 text-[12px] leading-5 text-brand">
        {typed}
        {showCursor && <Cursor />}
      </p>
    )
  }

  const full = toPlain(row)
  const valueStart = full.lastIndexOf(' ') + 1
  const prefix = typed.slice(0, Math.min(typed.length, valueStart))
  const value = typed.length > valueStart ? typed.slice(valueStart) : ''

  return (
    <p className="min-h-5 text-[12px] leading-5">
      <span className="text-fg-disabled">{prefix}</span>
      <span className="text-brand">{value}</span>
      {showCursor && <Cursor />}
    </p>
  )
}

export function TerminalStatus() {
  const { ref, inView } = useInView({ threshold: 0.4 })
  const { displayed, activeLine, done } = useTypewriterSequence(plainLines, {
    enabled: inView,
    getCharDelay: shellTypingCharDelay,
    getLinePause: shellTypingLinePause,
  })

  return (
    <div
      ref={ref}
      className="overflow-hidden rounded-[12px] border border-border bg-bg"
      aria-label="Broke-Agent status terminal"
    >
      <div className="flex items-center gap-2 border-b border-border bg-surface-sunken/90 px-3.5 py-2">
        <span className="size-1.5 rounded-full bg-brand/85" aria-hidden />
        <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-fg-disabled">
          agent shell
        </span>
        <span className="ml-auto font-mono text-[10px] text-fg-disabled">base · live</span>
      </div>

      <div className="space-y-1 px-4 py-3.5 font-mono sm:px-5">
        {rows.map((row, i) => {
          const typed = displayed[i] ?? ''
          const isActive = activeLine === i
          const show = typed.length > 0 || isActive || done

          return (
            <div
              key={row.id}
              className={cn(
                show ? 'opacity-100' : 'opacity-0',
                'gap' in row && row.gap && i > 0 && 'mt-2.5',
              )}
              aria-hidden={!show}
            >
              <TypedRow
                row={row}
                typed={show ? typed : ''}
                showCursor={isActive || (done && i === rows.length - 1)}
              />
            </div>
          )
        })}
      </div>
    </div>
  )
}
