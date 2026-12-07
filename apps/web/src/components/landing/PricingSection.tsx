import { useState } from 'react'
import { Check } from 'lucide-react'
import { compareRows, pricingPlans, type PricingCtaKind } from '../../data/landing'
import { cn } from '../../lib/cn'
import { Reveal } from '../shared/Reveal'
import { Badge } from '../ui/Badge'
import { Button } from '../ui/Button'
import { Card, CardContent, CardHeader, CardTitle } from '../ui/Card'
import { CompareCell } from './CompareCell'
import { GetStartedButton } from './GetStartedButton'
import { PlanPrice } from './PlanPrice'

function PlanCta({ kind }: { kind: PricingCtaKind }) {
  switch (kind) {
    case 'free':
      return (
        <div className="mt-auto">
          <GetStartedButton fullWidth className="w-full" size="md">
            Open free app
          </GetStartedButton>
        </div>
      )
    case 'trial':
      return (
        <div className="mt-auto">
          <GetStartedButton fullWidth className="w-full" size="md">
            Start 14-day trial
          </GetStartedButton>
        </div>
      )
    case 'contact':
      return (
        <a href="mailto:hello@broke-agent.app" className="mt-auto block">
          <Button variant="outline" className="w-full">
            Contact us
          </Button>
        </a>
      )
  }
}

export function PricingSection() {
  const [billing, setBilling] = useState<'monthly' | 'annual'>('monthly')

  return (
    <section
      id="pricing"
      aria-labelledby="pricing-heading"
      className="relative overflow-hidden border-t border-border py-20 md:py-28"
    >
      <div aria-hidden className="pointer-events-none absolute inset-0 grid-signal opacity-20" />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 50% 40% at 70% 20%, color-mix(in srgb, #3dff9a 10%, transparent), transparent 70%)',
        }}
      />
      <div className="relative mx-auto max-w-[1120px] px-5 sm:px-6">
        <Reveal className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-brand">
              Pricing
            </p>
            <h2
              id="pricing-heading"
              className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl"
            >
              Start free. Automate when you trust it.
            </h2>
            <p className="mt-4 text-fg-soft">
              Try the app with manual approvals, then unlock auto-trading under a spend limit —
              or talk to us for a team setup.
            </p>
          </div>
          <div
            className="inline-flex self-start rounded-[10px] border border-border bg-surface/90 p-1 shadow-panel backdrop-blur-sm"
            role="group"
            aria-label="Billing period"
          >
            <button
              type="button"
              aria-pressed={billing === 'monthly'}
              onClick={() => setBilling('monthly')}
              className={cn(
                'cursor-pointer rounded-[7px] px-4 py-2 text-sm font-medium transition-[background,color,transform] duration-200',
                billing === 'monthly'
                  ? 'bg-brand text-on-brand'
                  : 'text-fg-soft hover:text-fg',
              )}
            >
              Monthly
            </button>
            <button
              type="button"
              aria-pressed={billing === 'annual'}
              onClick={() => setBilling('annual')}
              className={cn(
                'cursor-pointer rounded-[7px] px-4 py-2 text-sm font-medium transition-[background,color,transform] duration-200',
                billing === 'annual'
                  ? 'bg-brand text-on-brand'
                  : 'text-fg-soft hover:text-fg',
              )}
            >
              Annual −15%
            </button>
          </div>
        </Reveal>

        <div className="mt-12 grid items-stretch gap-4 lg:grid-cols-3">
          {pricingPlans.map((plan, i) => (
            <Reveal key={plan.id} delay={100 + i * 90} className="h-full">
              <Card
                className={cn(
                  'relative flex h-full flex-col overflow-hidden transition-[transform,border-color,box-shadow] duration-300',
                  plan.featured
                    ? 'border-brand/55 bg-gradient-to-b from-brand-softest via-surface to-surface shadow-signal lg:-translate-y-2 lg:scale-[1.02]'
                    : 'bg-surface/80 transition-colors duration-300 hover:border-border-strong',
                )}
              >
                {plan.featured && (
                  <>
                    <div
                      aria-hidden
                      className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-brand to-transparent"
                    />
                    <div className="absolute right-4 top-4">
                      <Badge tone="brand">Popular</Badge>
                    </div>
                  </>
                )}
                <CardHeader className={cn(plan.featured && 'pt-7')}>
                  <p className="font-mono text-[11px] uppercase tracking-wider text-fg-soft">
                    {plan.eyebrow}
                  </p>
                  <CardTitle className="mt-2 text-2xl">{plan.title}</CardTitle>
                  <p className="mt-2 text-sm leading-relaxed text-fg-soft">{plan.body}</p>
                </CardHeader>
                <CardContent className="flex flex-1 flex-col gap-6">
                  <p className="flex items-baseline gap-2">
                    <PlanPrice plan={plan} billing={billing} />
                    <span className="font-mono text-sm text-fg-soft">{plan.period}</span>
                  </p>
                  <ul className="space-y-2.5 border-t border-border pt-5">
                    {plan.perks.map((perk) => (
                      <li key={perk} className="flex items-center gap-2.5 text-sm text-fg">
                        <span
                          className={cn(
                            'grid size-5 place-items-center rounded-[5px]',
                            plan.featured
                              ? 'bg-brand text-on-brand'
                              : 'bg-brand-soft text-brand',
                          )}
                        >
                          <Check className="size-3" strokeWidth={3} aria-hidden />
                        </span>
                        {perk}
                      </li>
                    ))}
                  </ul>
                  <PlanCta kind={plan.ctaKind} />
                </CardContent>
              </Card>
            </Reveal>
          ))}
        </div>

        <Reveal delay={320}>
          <Card className="mt-8 overflow-hidden border-border/80 bg-surface/70">
            <CardHeader className="flex flex-row items-center justify-between gap-3">
              <CardTitle>Compare plans</CardTitle>
              <p className="hidden font-mono text-[11px] text-fg-disabled sm:block">
                Side-by-side
              </p>
            </CardHeader>
            <div className="overflow-x-auto border-t border-border">
              <table className="w-full min-w-[560px] text-left text-sm">
                <thead className="bg-surface-sunken">
                  <tr>
                    <th className="px-5 py-3 font-medium sm:px-6">Feature</th>
                    <th className="px-5 py-3 text-center font-medium sm:px-6">Pilot</th>
                    <th className="bg-brand-softest px-5 py-3 text-center font-medium text-brand sm:px-6">
                      Agent
                    </th>
                    <th className="px-5 py-3 text-center font-medium sm:px-6">Team</th>
                  </tr>
                </thead>
                <tbody>
                  {compareRows.map((row) => (
                    <tr
                      key={row.feature}
                      className="border-t border-border transition-colors duration-150 hover:bg-neutral-secondary-soft"
                    >
                      <th scope="row" className="px-5 py-3.5 font-medium text-fg sm:px-6">
                        {row.feature}
                      </th>
                      <td className="px-5 py-3.5 text-center sm:px-6">
                        <CompareCell value={row.launch} />
                      </td>
                      <td className="bg-brand-softest/40 px-5 py-3.5 text-center sm:px-6">
                        <CompareCell value={row.scale} />
                      </td>
                      <td className="px-5 py-3.5 text-center sm:px-6">
                        <CompareCell value={row.enterprise} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </Reveal>
      </div>
    </section>
  )
}
