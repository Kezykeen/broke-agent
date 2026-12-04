import { Check } from 'lucide-react'
import { outcomeBullets, outcomes } from '../../data/landing'
import { CountUpValue } from '../shared/CountUpValue'
import { Reveal } from '../shared/Reveal'
import { Card, CardContent } from '../ui/Card'

export function OutcomesSection() {
  return (
    <section
      id="outcomes"
      aria-labelledby="outcomes-heading"
      className="border-b border-border py-20 md:py-24"
    >
      <div className="mx-auto grid max-w-[1120px] gap-12 px-5 sm:px-6 lg:grid-cols-[1fr_1.15fr] lg:items-center">
        <div>
          <Reveal>
            <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-brand">
              At a glance
            </p>
            <h2
              id="outcomes-heading"
              className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl"
            >
              Simple numbers. Real controls.
            </h2>
            <p className="mt-4 text-fg-soft">
              How strong a recommendation looks, what data costs, what’s waiting on you, and
              where the portfolio stands — simple numbers when an agent can spend.
            </p>
          </Reveal>
          <ul className="mt-8 space-y-3">
            {outcomeBullets.map((item, i) => (
              <Reveal
                key={item}
                as="li"
                delay={100 + i * 90}
                className="flex items-center gap-2.5 text-sm text-fg"
              >
                <span className="grid size-5 place-items-center rounded-[5px] bg-brand-soft text-brand transition-transform duration-200 hover:scale-110">
                  <Check className="size-3.5" aria-hidden />
                </span>
                {item}
              </Reveal>
            ))}
          </ul>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          {outcomes.map((item, i) => {
            const revealDelay = 80 + i * 100
            // Reveal transition is 750ms — start counting once the card has settled in.
            const countDelay = revealDelay + 750

            return (
            <Reveal key={item.label} delay={revealDelay}>
              <Card className="transition-colors duration-300 hover:border-border-strong">
                <CardContent className="pt-5">
                  <p className="font-mono text-3xl font-semibold tracking-tight text-brand tabular-nums">
                    <CountUpValue
                      target={item.target}
                      decimals={item.decimals}
                      prefix={item.prefix}
                      suffix={item.suffix}
                      startDelay={countDelay}
                    />
                  </p>
                  <p className="mt-2 text-sm font-medium text-fg">{item.label}</p>
                  <p className="mt-1 font-mono text-[11px] text-fg-soft">{item.note}</p>
                </CardContent>
              </Card>
            </Reveal>
            )
          })}
        </div>
      </div>
    </section>
  )
}
