import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { LiveDot } from '../shared/LiveDot'
import { Badge } from '../ui/Badge'
import { Button } from '../ui/Button'

export function CtaSection() {
  return (
    <section
      aria-labelledby="cta-heading"
      className="relative overflow-hidden border-t border-border bg-bg py-16 md:py-20"
    >
      <div aria-hidden className="pointer-events-none absolute inset-0 grid-signal opacity-[0.22]" />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 55% 70% at 50% 40%, color-mix(in srgb, #3dff9a 14%, transparent), transparent 68%), radial-gradient(ellipse 35% 40% at 80% 80%, color-mix(in srgb, #0052ff 12%, transparent), transparent 70%)',
        }}
      />
      <div className="relative mx-auto max-w-[1120px] px-5 sm:px-6">
        <div className="overflow-hidden rounded-[16px] border border-brand/25 bg-surface/80 shadow-signal backdrop-blur-md">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-surface-sunken/80 px-5 py-3 sm:px-6">
            <LiveDot label="Ready when you are" />
            <div className="flex flex-wrap gap-2">
              <Badge tone="chain">Base</Badge>
              <Badge tone="brand">Your limits</Badge>
              <Badge tone="neutral" className="normal-case tracking-normal">
                Full history
              </Badge>
            </div>
          </div>
          <div className="grid gap-8 px-5 py-10 sm:px-8 md:grid-cols-[1.2fr_0.8fr] md:items-center md:py-12 lg:px-10">
            <div>
              <h2
                id="cta-heading"
                className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl md:text-[42px] md:leading-[1.1]"
              >
                Set your plan. Let the agent do the watching.
              </h2>
              <p className="mt-4 max-w-xl text-fg-soft">
                For crypto holders who want stock exposure on Base — with clear reasons behind
                every trade.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Link to="/app">
                  <Button size="lg">
                    Open the app
                    <ArrowRight className="size-4" aria-hidden />
                  </Button>
                </Link>
                <a href="mailto:desk@broke-agent.app">
                  <Button variant="secondary" size="lg">
                    Talk to us
                  </Button>
                </a>
              </div>
            </div>
            <div className="rounded-[12px] border border-border bg-bg/70 p-4 font-mono text-[11px] leading-relaxed text-mono sm:p-5">
              <p className="text-brand">$ broke-agent status</p>
              <p className="mt-3 text-fg-soft">network ......... Base</p>
              <p className="text-fg-soft">your plan ....... active</p>
              <p className="text-fg-soft">auto-spend ...... off until approved</p>
              <p className="text-fg-soft">data costs ...... visible</p>
              <p className="mt-3 text-brand">ok · waiting for you</p>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
