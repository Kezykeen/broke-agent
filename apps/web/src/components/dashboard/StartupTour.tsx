import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useLocation, useNavigate } from 'react-router-dom'
import { Button } from '../ui/Button'
import { cn } from '../../lib/cn'
import { appPath, planPath } from '../../data/dashboardNav'

/** One stop of the tour: the page it opens and the element it points at (`data-tour`). */
type TourStep = {
  path: string
  /** `data-tour` value to spotlight; none = a centred card. */
  target?: string
  title: string
  body: string
}

export function tourSteps(firstPlanId: string | null): TourStep[] {
  return [
    {
      path: appPath('overview'),
      title: 'Welcome to Broke-Agent',
      body: 'Broke-Agent reads market news and research, then suggests or makes small stock-token trades inside limits you set. This tour walks you through each page so you know where everything lives.',
    },
    {
      path: appPath('overview'),
      target: 'getting-started',
      title: 'Your setup checklist',
      body: 'Overview is your home page. This checklist ticks itself off as you finish setting up, so you can leave and come back.',
    },
    {
      path: planPath(),
      target: 'plan-create',
      title: 'Start with a plan',
      body: 'A plan is the stocks you want, how much of your budget goes to each, your risk level and a mode. Advisor and Copilot suggest trades for you to approve; Autopilot trades on its own inside your limits.',
    },
    firstPlanId
      ? {
          path: planPath(firstPlanId),
          target: 'spend-limit',
          title: 'Set a spend limit',
          body: 'Open a plan to sign its spend limit. It lets the app swap only your USDC for the plan\'s stocks, sent straight to your own wallet, up to this amount per period. You need USDC on Base, and gas is paid from your wallet.',
        }
      : {
          path: planPath(),
          title: 'Then set a spend limit',
          body: 'Each plan has its own spend limit, inside the plan once you create it. It lets the app swap only your USDC for the plan\'s stocks, sent straight to your own wallet. You need USDC on Base, and gas is paid from your wallet.',
        },
    {
      path: appPath('approvals'),
      target: 'approvals',
      title: 'Approve suggestions',
      body: 'Suggested trades wait here. Approve to trade or dismiss to skip. If a trade fails, its card says why and offers Retry.',
    },
    {
      path: appPath('decisions'),
      target: 'decisions',
      title: 'See why',
      body: 'Every buy, sell and hold is explained here: the news behind it, the research and news scores, and each check it passed or stopped at.',
    },
    {
      path: appPath('portfolio'),
      target: 'holdings',
      title: 'What you own',
      body: 'Portfolio shows the stocks in your wallet and what they are worth.',
    },
    {
      path: appPath('execution'),
      target: 'trade-history',
      title: 'Every trade, on the record',
      body: 'Completed and failed trades, with links to each transaction on Base.',
    },
    firstPlanId
      ? {
          path: planPath(firstPlanId),
          title: 'Plan preferences',
          body: 'Each plan keeps its own stocks and allocation. You can replay this tour from Getting started.',
        }
      : {
          path: planPath(),
          title: 'Plan preferences',
          body: 'Each plan keeps its own stocks and allocation. You can replay this tour from Getting started.',
        },
    {
      path: appPath('overview'),
      title: 'You\'re ready',
      body: 'Create a plan, sign its spend limit and add USDC on Base. Suggestions will show up in Approvals.',
    },
  ]
}

const PAD = 8
const CARD_W = 340

/** The first element with this `data-tour` value that is on screen (sidebars exist twice). */
function findTarget(name: string): HTMLElement | null {
  const els = document.querySelectorAll<HTMLElement>(`[data-tour="${name}"]`)
  for (const el of els) {
    const r = el.getBoundingClientRect()
    if (r.width > 0 && r.height > 0) return el
  }
  return null
}

/** Guided tour on first open: walks page to page and spotlights where things are. */
export function StartupTour({
  open,
  onDone,
  firstPlanId,
}: {
  open: boolean
  onDone: () => void
  firstPlanId: string | null
}) {
  const navigate = useNavigate()
  const location = useLocation()
  const steps = useMemo(() => tourSteps(firstPlanId), [firstPlanId])
  const [i, setI] = useState(0)
  const [rect, setRect] = useState<DOMRect | null>(null)
  const cardRef = useRef<HTMLDivElement>(null)
  const step = steps[Math.min(i, steps.length - 1)]!
  const last = i === steps.length - 1

  // Open the step's page.
  useEffect(() => {
    if (open && location.pathname !== step.path) navigate(step.path)
  }, [open, step.path, location.pathname, navigate])

  // Find the spotlighted element once the page renders, scroll to it, and follow it.
  useEffect(() => {
    setRect(null)
    if (!open || !step.target) return
    let raf = 0
    let el: HTMLElement | null = null
    const started = performance.now()
    const tick = () => {
      if (!el || !el.isConnected) {
        el = findTarget(step.target!)
        if (el) el.scrollIntoView({ block: 'center', behavior: 'smooth' })
        else if (performance.now() - started > 4000) return
      }
      if (el) {
        const r = el.getBoundingClientRect()
        setRect((prev) =>
          prev && prev.top === r.top && prev.left === r.left && prev.width === r.width && prev.height === r.height
            ? prev
            : r,
        )
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [open, step.target, location.pathname])

  useEffect(() => {
    if (open) cardRef.current?.focus()
  }, [open, i])

  if (!open) return null

  const finish = () => {
    setI(0)
    onDone()
  }
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') finish()
    if (e.key === 'ArrowRight' && !last) setI(i + 1)
    if (e.key === 'ArrowLeft' && i > 0) setI(i - 1)
  }

  // Card beside the spotlight: below it when there is room, else above; centred otherwise.
  const vw = window.innerWidth
  const vh = window.innerHeight
  const width = Math.min(CARD_W, vw - 24)
  let cardStyle: React.CSSProperties = {
    width,
    left: (vw - width) / 2,
    top: Math.max(24, vh / 2 - 120),
  }
  if (rect) {
    const left = Math.min(Math.max(12, rect.left), vw - width - 12)
    const below = rect.bottom + PAD + 12
    const roomBelow = vh - below > 200
    cardStyle = roomBelow
      ? { width, left, top: below }
      : { width, left, top: Math.max(12, rect.top - PAD - 12), transform: 'translateY(-100%)' }
    // A tall target (a whole page) leaves no room either side: pin the card to the bottom.
    if (!roomBelow && rect.top - PAD - 12 < 200) {
      cardStyle = { width, left: vw - width - 16, bottom: 16 }
    }
  }

  return createPortal(
    <div className="fixed inset-0 z-[100]" onKeyDown={onKey}>
      {/* Blocks clicks on the page while touring; the spotlight's shadow dims the rest. */}
      <div className={cn('absolute inset-0', !rect && 'bg-black/60')} onClick={(e) => e.stopPropagation()} />
      {rect && (
        <div
          aria-hidden
          className="pointer-events-none absolute rounded-[12px] ring-2 ring-brand transition-all duration-200"
          style={{
            top: rect.top - PAD,
            left: rect.left - PAD,
            width: rect.width + PAD * 2,
            height: rect.height + PAD * 2,
            boxShadow: '0 0 0 9999px rgb(0 0 0 / 0.6)',
          }}
        />
      )}

      <div
        ref={cardRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-title"
        className="absolute rounded-[12px] border border-border bg-surface p-4 shadow-xl outline-none"
        style={cardStyle}
      >
        <p className="text-[11px] font-medium uppercase tracking-wide text-fg-soft">
          Step {i + 1} of {steps.length}
        </p>
        <h2 id="tour-title" className="mt-1 text-base font-semibold text-fg">
          {step.title}
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-fg-soft">{step.body}</p>

        <ol className="mt-4 flex gap-1" aria-label="Tour progress">
          {steps.map((s, n) => (
            <li
              key={`${s.title}-${n}`}
              aria-current={n === i ? 'step' : undefined}
              className={cn('h-1 flex-1 rounded-full', n <= i ? 'bg-brand' : 'bg-neutral-secondary-medium')}
            >
              <span className="sr-only">{s.title}</span>
            </li>
          ))}
        </ol>

        <div className="mt-4 flex items-center justify-between gap-2">
          <Button size="sm" variant="ghost" onClick={finish}>
            Skip tour
          </Button>
          <div className="flex gap-2">
            {i > 0 && (
              <Button size="sm" variant="outline" onClick={() => setI(i - 1)}>
                Back
              </Button>
            )}
            <Button size="sm" onClick={() => (last ? finish() : setI(i + 1))}>
              {last ? 'Finish' : 'Next'}
            </Button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  )
}
