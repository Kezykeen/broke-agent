import { Reveal } from '../shared/Reveal'
import { Card, CardContent } from '../ui/Card'

// Plain-words version of how the agent scores a stock. Mirrors the engine:
// packages/listening (news), packages/research/src/signal.ts (research) and
// packages/decision/src/config.ts (risk blend and the ±0.3 line).

const SCORES = [
  {
    name: 'News',
    body: 'What trusted reporting says. Each story is rated for trust; weak, unconfirmed or old stories count less or not at all.',
  },
  {
    name: 'Research',
    body: 'What the company\'s numbers say: price trend, momentum, valuation and how much the price swings.',
  },
  {
    name: 'Combined',
    body: 'News and research blended by your risk level. This is the score the agent acts on.',
  },
]

/** −1 … +1 split into the sell, hold and buy zones. */
function ScoreScale() {
  const at = (v: number) => `${((v + 1) / 2) * 100}%`
  return (
    <div role="img" aria-label="Combined score: below −0.30 sell, −0.30 to +0.30 hold, above +0.30 buy.">
      <div className="relative h-8 overflow-hidden rounded-[8px] border border-border">
        <span className="absolute inset-y-0 left-0 grid place-items-center bg-fg-danger/15 font-mono text-[11px] uppercase tracking-wider text-fg-danger" style={{ width: at(-0.3) }}>
          Sell
        </span>
        <span className="absolute inset-y-0 grid place-items-center bg-surface-sunken font-mono text-[11px] uppercase tracking-wider text-fg-soft" style={{ left: at(-0.3), width: '30%' }}>
          Hold
        </span>
        <span className="absolute inset-y-0 right-0 grid place-items-center bg-brand-soft font-mono text-[11px] uppercase tracking-wider text-brand" style={{ width: at(-0.3) }}>
          Buy
        </span>
      </div>
      <div className="relative mt-1 h-4 font-mono text-[10px] text-fg-disabled" aria-hidden>
        <span className="absolute left-0">−1</span>
        <span className="absolute -translate-x-1/2" style={{ left: at(-0.3) }}>−0.30</span>
        <span className="absolute -translate-x-1/2" style={{ left: at(0.3) }}>+0.30</span>
        <span className="absolute right-0">+1</span>
      </div>
    </div>
  )
}

export function ScoresExplainer() {
  return (
    <div id="scores" className="mt-16 scroll-mt-20">
      <Reveal>
        <h3 className="text-2xl font-semibold tracking-tight">How the scores work</h3>
        <p className="mt-3 max-w-2xl text-fg-soft">
          Every stock the agent checks gets three scores, each from −1 (bad) to +1 (good).
        </p>
      </Reveal>

      <Reveal delay={80}>
        <Card className="mt-6">
          <CardContent className="space-y-6 pt-6">
            <dl className="grid gap-5 sm:grid-cols-3">
              {SCORES.map((s) => (
                <div key={s.name}>
                  <dt className="font-mono text-[11px] uppercase tracking-wider text-brand">{s.name}</dt>
                  <dd className="mt-1.5 text-sm leading-relaxed text-fg-soft">{s.body}</dd>
                </div>
              ))}
            </dl>
            <ScoreScale />
            <p className="text-[13px] leading-relaxed text-fg-soft">
              <span className="text-fg">A score alone never moves money.</span> Every trade also has
              to pass the safety checks and fit your spend limit. You can see each score and check on
              the Decisions page.
            </p>
          </CardContent>
        </Card>
      </Reveal>
    </div>
  )
}
