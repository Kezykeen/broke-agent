import { integrations } from '../../data/landing'
import { marqueeDurationSeconds } from '../../functions/marquee'
import { useMarqueeRepeats } from '../../hooks/useMarqueeRepeats'
import { Reveal } from '../shared/Reveal'
import { IntegrationMark } from './IntegrationMark'

export function IntegrationsMarquee() {
  const { viewportRef, measureRef, repeats } = useMarqueeRepeats()

  const trackItems = Array.from({ length: repeats }, () => integrations).flat()

  return (
    <section
      aria-labelledby="integrations-heading"
      className="border-b border-border bg-bg"
    >
      <div className="mx-auto max-w-[1120px] px-5 pt-16 sm:px-6 md:pt-20">
        <Reveal>
          <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-brand">
            Trusted sources
          </p>
          <h2
            id="integrations-heading"
            className="mt-3 max-w-3xl text-3xl font-semibold tracking-tight sm:text-4xl"
          >
            Built on data you can recognize.
          </h2>
          <p className="mt-4 max-w-2xl text-fg-soft">
            Prices, news, filings, and social posts come from known providers. Trades complete on Base —
            the same network as your wallet.
          </p>
        </Reveal>

        <Reveal delay={120} className="relative mt-10 pb-12 md:pb-14">
          <div
            aria-hidden
            className="pointer-events-none absolute inset-y-0 left-0 z-[2] w-10 bg-gradient-to-r from-bg to-transparent sm:w-16"
          />
          <div
            aria-hidden
            className="pointer-events-none absolute inset-y-0 right-0 z-[2] w-10 bg-gradient-to-l from-bg to-transparent sm:w-16"
          />

          <ul
            ref={measureRef}
            aria-hidden
            className="pointer-events-none absolute -left-[9999px] top-0 flex items-center"
          >
            {integrations.map((item) => (
              <li key={`measure-${item.name}`} className="flex items-center">
                <span className="px-5">
                  <IntegrationMark name={item.name} role={item.role} />
                </span>
                <span className="text-border-strong" aria-hidden>
                  ·
                </span>
              </li>
            ))}
          </ul>

          <div ref={viewportRef} className="group/marquee relative overflow-hidden">
            <div
              className="marquee-track flex w-max animate-[marquee_140s_linear_infinite] will-change-transform group-hover/marquee:[animation-play-state:paused]"
              style={{ animationDuration: `${marqueeDurationSeconds(repeats)}s` }}
            >
              {[0, 1].map((copy) => (
                <ul
                  key={copy}
                  className="flex shrink-0 items-center"
                  aria-hidden={copy === 1}
                >
                  {trackItems.map((item, i) => (
                    <li key={`${copy}-${item.name}-${i}`} className="group/item flex items-center">
                      <span className="px-5 sm:px-7">
                        <IntegrationMark name={item.name} role={item.role} />
                      </span>
                      <span className="select-none text-border-strong transition-colors duration-200 group-hover/item:text-brand/50" aria-hidden>
                        ·
                      </span>
                    </li>
                  ))}
                </ul>
              ))}
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  )
}
