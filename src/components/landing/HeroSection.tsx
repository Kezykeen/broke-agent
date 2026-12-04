import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { LiveDot } from '../shared/LiveDot'
import { Badge } from '../ui/Badge'
import { Button } from '../ui/Button'
import { heroStats } from '../../data/landing'

export function HeroSection() {
  return (
    <section
      id="top"
      aria-labelledby="hero-heading"
      className="relative overflow-hidden border-b border-border"
    >
      <div aria-hidden className="pointer-events-none absolute inset-0 grid-signal opacity-[0.35]" />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 70% 50% at 50% -10%, color-mix(in srgb, #3dff9a 16%, transparent), transparent 65%), radial-gradient(ellipse 40% 35% at 85% 40%, color-mix(in srgb, #0052ff 14%, transparent), transparent 70%)',
        }}
      />
      <div className="relative mx-auto max-w-[1120px] px-5 pb-20 pt-16 sm:px-6 md:pb-28 md:pt-24">
        <div className="animate-fade-up flex flex-wrap items-center gap-3">
          <LiveDot label="Agent ready" />
          <Badge tone="brand">Stocks on Base</Badge>
        </div>
        <h1
          id="hero-heading"
          className="animate-fade-up delay-100 mt-6 max-w-4xl text-4xl font-semibold tracking-tight text-balance sm:text-5xl md:text-[64px] md:leading-[1.05]"
        >
          An AI stock broker that asks before it spends.
        </h1>
        <p className="animate-fade-up delay-200 mt-5 max-w-2xl text-base text-fg-soft sm:text-lg">
          Connect your wallet, set how much risk you want, and pick companies you care about.
          Broke-Agent researches them, filters noisy news, and can buy stocks on Base —
          inside the limits you set.
        </p>
        <div className="animate-fade-up delay-300 mt-9 flex flex-wrap items-center gap-3">
          <Link to="/app">
            <Button size="lg">
              Open the app
              <ArrowRight className="size-4" aria-hidden />
            </Button>
          </Link>
          <a href="#flow">
            <Button variant="secondary" size="lg">
              See how it works
            </Button>
          </a>
        </div>

        <div className="animate-fade-up delay-400 mt-16 grid gap-3 sm:grid-cols-3">
          {heroStats.map((stat) => (
            <div
              key={stat.k}
              className="rounded-[10px] border border-border bg-surface/70 px-4 py-3 backdrop-blur-sm"
            >
              <p className="font-mono text-[11px] uppercase tracking-wider text-fg-soft">
                {stat.k}
              </p>
              <p className="mt-1 font-mono text-sm font-medium text-fg">{stat.v}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
