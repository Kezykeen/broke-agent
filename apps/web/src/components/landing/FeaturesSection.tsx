import { Radio, ShieldCheck, Wallet, Zap, type LucideIcon } from 'lucide-react'
import { features, type FeatureIconKey } from '../../data/landing'
import { cn } from '../../lib/cn'
import { Reveal } from '../shared/Reveal'
import { ScoresExplainer } from './ScoresExplainer'
import { Card, CardContent, CardHeader, CardTitle } from '../ui/Card'

const featureIcons: Record<FeatureIconKey, LucideIcon> = {
  radio: Radio,
  zap: Zap,
  shield: ShieldCheck,
  wallet: Wallet,
}

export function FeaturesSection() {
  return (
    <section
      id="features"
      aria-labelledby="features-heading"
      className="border-b border-border py-20 md:py-24"
    >
      <div className="mx-auto max-w-[1120px] px-5 sm:px-6">
        <Reveal>
          <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-brand">
            Product
          </p>
          <h2
            id="features-heading"
            className="mt-3 max-w-3xl text-3xl font-semibold tracking-tight sm:text-4xl"
          >
            Research first. Trade only when the plan says so.
          </h2>
          <p className="mt-4 max-w-2xl text-fg-soft">
            Broke-Agent gathers prices and news, scores what matters, then follows your rules.
            AI helps with reading — your limits decide when money moves.
          </p>
        </Reveal>

        <ul className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((feature, i) => {
            const Icon = featureIcons[feature.iconKey]
            return (
              <Reveal
                as="li"
                key={feature.title}
                delay={80 + i * 70}
                className={cn(i === 0 && 'sm:col-span-2 lg:col-span-2')}
              >
                <Card
                  interactive
                  className={cn(
                    'feature-card h-full',
                    i === 0 && 'min-h-[220px]',
                  )}
                >
                  <CardHeader>
                    <div className="flex items-center justify-between gap-3">
                      <span className="grid size-9 place-items-center rounded-[8px] border border-border bg-brand-softest text-brand transition-[border-color,background,transform] duration-300 group-hover:border-brand/45 group-hover:bg-brand-soft group-hover:scale-105">
                        <Icon className="size-4 transition-transform duration-300 group-hover:scale-110" aria-hidden />
                      </span>
                      <span className="font-mono text-[11px] text-fg-disabled">
                        0{i + 1}
                      </span>
                    </div>
                    <CardTitle className={cn('mt-4', i === 0 && 'text-xl sm:text-2xl')}>
                      {feature.title}
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <p className="text-sm leading-relaxed text-fg-soft">{feature.body}</p>
                  </CardContent>
                </Card>
              </Reveal>
            )
          })}
        </ul>

        <ScoresExplainer />
      </div>
    </section>
  )
}
