import { useNavigate, useSearchParams } from 'react-router-dom'
import { Check } from 'lucide-react'
import { Badge } from '../ui/Badge'
import { Button } from '../ui/Button'
import { Card, CardContent, CardHeader, CardTitle } from '../ui/Card'
import { useBook } from '../../providers/BookProvider'
import { gettingStarted } from '../../functions/onboarding'
import { cn } from '../../lib/cn'

/** Overview checklist: ticks itself off from real state; hides once all done or dismissed. */
export function GettingStartedCard() {
  const navigate = useNavigate()
  const [, setParams] = useSearchParams()
  const book = useBook()
  if (book.bookHydrating || book.onboarding?.checklistHiddenAt) return null

  const items = gettingStarted(book)
  const done = items.filter((i) => i.done).length
  if (done === items.length) return null

  return (
    <Card data-tour="getting-started">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
        <div>
          <CardTitle>Getting started</CardTitle>
          <p className="mt-1 text-sm text-fg-soft">Five steps to your first trade. Each one ticks itself off.</p>
        </div>
        <div className="flex items-center gap-2">
          <Badge tone="brand">{done} of {items.length}</Badge>
          <Button size="sm" variant="ghost" onClick={() => setParams((p) => { p.set('tour', '1'); return p })}>
            Take the tour
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => void book.setOnboarding({ checklistHiddenAt: new Date().toISOString() })}
          >
            Hide
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        <ol className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
          {items.map((item, n) => (
            <li key={item.id}>
              <button
                type="button"
                disabled={item.done}
                onClick={() => navigate(item.to)}
                className={cn(
                  'flex h-full w-full flex-col gap-1 rounded-[10px] border p-3 text-left transition-colors',
                  item.done
                    ? 'border-border bg-surface-sunken/40'
                    : 'border-border bg-surface-sunken/70 hover:border-brand/40',
                )}
              >
                <span className="flex items-center gap-2">
                  <span
                    className={cn(
                      'grid size-5 shrink-0 place-items-center rounded-full border font-mono text-[10px]',
                      item.done ? 'border-brand bg-brand text-on-brand' : 'border-border text-fg-soft',
                    )}
                    aria-hidden
                  >
                    {item.done ? <Check className="size-3" /> : n + 1}
                  </span>
                  <span className={cn('text-sm font-medium', item.done ? 'text-fg-soft line-through' : 'text-fg')}>
                    {item.label}
                  </span>
                  <span className="sr-only">{item.done ? '(done)' : '(to do)'}</span>
                </span>
                {!item.done && <span className="text-[12px] leading-snug text-fg-soft">{item.hint}</span>}
              </button>
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  )
}
