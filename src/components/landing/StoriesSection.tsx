import { Reveal } from '../shared/Reveal'
import { BuildersCarousel } from './BuildersCarousel'

export function StoriesSection() {
  return (
    <section
      id="stories"
      aria-labelledby="stories-heading"
      className="border-b border-border bg-surface py-20 md:py-24"
    >
      <div className="mx-auto max-w-[1120px] px-5 sm:px-6">
        <Reveal>
          <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-brand">
            Stories
          </p>
          <h2
            id="stories-heading"
            className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl"
          >
            What early users say after they try it
          </h2>
          <p className="mt-4 max-w-2xl text-fg-soft">
            Less noise, clearer reasons, and costs you can see — without giving up control.
          </p>
        </Reveal>
        <Reveal delay={140}>
          <BuildersCarousel />
        </Reveal>
      </div>
    </section>
  )
}
