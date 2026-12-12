import { useState } from 'react'
import { Modal } from '../ui/Modal'
import { Button } from '../ui/Button'
import { cn } from '../../lib/cn'

const STEPS = [
  {
    title: 'What Broke-Agent does',
    body: 'It reads market news and research, then suggests or makes small stock-token trades within limits you set.',
  },
  {
    title: 'Create a plan',
    body: 'Choose the stocks you care about and how much of your budget goes to each.',
  },
  {
    title: 'Choose a mode',
    body: 'Advisor and Copilot suggest trades for you to approve. Autopilot trades on its own, inside your limits.',
  },
  {
    title: 'Set a spend limit',
    body: 'You sign a permission for up to an amount you choose per period. It only lets the app swap USDC for the stock tokens in your plan, sent to your own wallet. You need USDC on Base; the app pays the gas.',
  },
  {
    title: 'Approve and follow',
    body: 'Suggestions appear in Approvals. Decisions shows why each one was made. Trades shows what completed.',
  },
] as const

/** The 5-step guide shown on first open after connecting a wallet. */
export function StartupTour({ open, onDone }: { open: boolean; onDone: () => void }) {
  const [i, setI] = useState(0)
  const step = STEPS[i]
  const last = i === STEPS.length - 1
  const finish = () => {
    setI(0)
    onDone()
  }

  return (
    <Modal open={open} title={step.title} description={`Step ${i + 1} of ${STEPS.length}`} onClose={finish}>
      <p className="text-sm leading-relaxed text-fg">{step.body}</p>

      <ol className="mt-5 flex gap-1.5" aria-label="Tour progress">
        {STEPS.map((s, n) => (
          <li
            key={s.title}
            aria-current={n === i ? 'step' : undefined}
            className={cn('h-1 flex-1 rounded-full', n <= i ? 'bg-brand' : 'bg-neutral-secondary-medium')}
          >
            <span className="sr-only">{s.title}</span>
          </li>
        ))}
      </ol>

      <div className="mt-6 flex items-center justify-between gap-2">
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
            {last ? 'Get started' : 'Next'}
          </Button>
        </div>
      </div>
    </Modal>
  )
}
