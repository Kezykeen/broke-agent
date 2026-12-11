import { flowSteps } from '../../data/landing'
import { LiveDot } from '../shared/LiveDot'
import { Reveal } from '../shared/Reveal'
import { Card, CardContent } from '../ui/Card'

export function HowItWorksSection() {
  return (
    <section
      id="flow"
      aria-labelledby="flow-heading"
      className="border-b border-border bg-surface py-20 md:py-24"
    >
      <div className="mx-auto max-w-[1120px] px-5 sm:px-6">
        <Reveal>
          <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-brand">
            How it works
          </p>
          <h2
            id="flow-heading"
            className="mt-3 max-w-3xl text-3xl font-semibold tracking-tight sm:text-4xl"
          >
            Research. Verify News. Your rules. Then a trade — or not.
          </h2>
          <p className="mt-4 max-w-2xl text-fg-soft">
            Ideas come from prices and headlines. Your plan sets the limits. Only the last step
            can touch your wallet.
          </p>
        </Reveal>

        <div className="mt-12 grid gap-3 lg:grid-cols-3">
          {flowSteps.map((item, i) => (
            <Reveal key={item.part} delay={100 + i * 90}>
              <Card className="bg-bg transition-colors duration-300 hover:border-border-strong">
                <CardContent className="pt-5">
                  <p className="font-mono text-[11px] text-brand">STEP {item.part}</p>
                  <p className="mt-2 text-lg font-semibold tracking-tight">{item.title}</p>
                  <p className="mt-2 text-sm text-fg-soft">{item.body}</p>
                  <p className="mt-4 font-mono text-[11px] uppercase tracking-wider text-fg-disabled">
                    {item.meta}
                  </p>
                </CardContent>
              </Card>
            </Reveal>
          ))}
        </div>

        <Reveal delay={380}>
          <Card className="mt-3 border-brand/30 bg-brand-softest shadow-signal">
            <CardContent className="flex flex-col gap-4 py-5 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="font-mono text-[11px] text-brand">STEP 04</p>
                <p className="mt-1 text-lg font-semibold tracking-tight">
                  Decide, then trade on Base
                </p>
                <p className="mt-1 text-sm text-fg-soft">
                  Rules first. If a trade clears your limits, it can go through — and you can see why.
                </p>
              </div>
              <LiveDot label="Spend path ready" />
            </CardContent>
          </Card>
        </Reveal>
      </div>
    </section>
  )
}
