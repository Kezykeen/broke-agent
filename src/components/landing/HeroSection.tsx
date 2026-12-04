import type { CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { heroStats } from '../../data/landing'
import { LiveDot } from '../shared/LiveDot'
import { Badge } from '../ui/Badge'
import { Button } from '../ui/Button'
import { HeroAtmosphere } from './HeroAtmosphere'
import { HeroDesk } from './HeroDesk'

export function HeroSection() {
  return (
    <section
      id="top"
      aria-labelledby="hero-heading"
      className="relative overflow-hidden border-b border-border"
    >
      <HeroAtmosphere />

      <div className="relative mx-auto max-w-[1120px] px-5 pb-20 pt-14 sm:px-6 md:pb-24 md:pt-20">
        <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:gap-14">
          <div className="lg:pt-2">
            <div
              className="hero-enter flex flex-wrap items-center gap-3"
              style={{ '--hero-delay': '0ms' } as CSSProperties}
            >
              <LiveDot label="Agent ready" />
              <Badge tone="brand">Stocks on Base</Badge>
            </div>

            <h1
              id="hero-heading"
              className="hero-enter hero-title mt-6 max-w-xl text-4xl font-semibold tracking-tight text-balance sm:text-5xl md:text-[56px] md:leading-[1.05]"
              style={{ '--hero-delay': '90ms' } as CSSProperties}
            >
              An AI stock broker that asks before it spends.
            </h1>

            <p
              className="hero-enter mt-5 max-w-lg text-base text-fg-soft sm:text-lg"
              style={{ '--hero-delay': '200ms' } as CSSProperties}
            >
              Connect your wallet, set how much risk you want, and pick companies you care about.
              Broke-Agent researches them, filters noisy news, and can buy stocks on Base —
              inside the limits you set.
            </p>

            <div
              className="hero-enter mt-9 flex flex-wrap items-center gap-3"
              style={{ '--hero-delay': '320ms' } as CSSProperties}
            >
              <Link to="/app">
                <Button size="lg" className="group">
                  Open the app
                  <ArrowRight
                    className="size-4 transition-transform duration-200 group-hover:translate-x-0.5"
                    aria-hidden
                  />
                </Button>
              </Link>
              <a href="#flow">
                <Button variant="secondary" size="lg">
                  See how it works
                </Button>
              </a>
            </div>
          </div>

          <div className="relative lg:justify-self-end lg:w-full lg:max-w-[440px]">
            <div
              aria-hidden
              className="hero-desk-glow pointer-events-none absolute -inset-6 -z-10 rounded-[28px] opacity-70 blur-2xl"
              style={{
                background:
                  'radial-gradient(ellipse 70% 65% at 50% 45%, color-mix(in srgb, #0052ff 22%, transparent), color-mix(in srgb, #3dff9a 6%, transparent) 55%, transparent 75%)',
              }}
            />
            <HeroDesk />
          </div>
        </div>

        <div className="mt-12 grid gap-3 sm:grid-cols-3">
          {heroStats.map((stat, i) => (
            <div
              key={stat.k}
              className="hero-stat rounded-[10px] border border-border bg-surface/75 px-4 py-3 backdrop-blur-sm transition-colors duration-200 hover:border-border-strong hover:bg-surface"
              style={{ '--hero-delay': `${520 + i * 90}ms` } as CSSProperties}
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
