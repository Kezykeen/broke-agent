import { ArrowLeft, ArrowRight } from 'lucide-react'
import { stories } from '../../data/landing'
import { STORY_INTERVAL_MS, useStoryCarousel } from '../../hooks/useStoryCarousel'
import { cn } from '../../lib/cn'
import { Badge } from '../ui/Badge'
import { Button } from '../ui/Button'
import { Card, CardContent } from '../ui/Card'

export function BuildersCarousel() {
  const { index, paused, setPaused, goTo, goPrev, goNext, regionRef } = useStoryCarousel(
    stories.length,
  )

  return (
    <Card
      elevated
      className="mt-10 overflow-hidden transition-[border-color,box-shadow] duration-300 hover:border-brand/25"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setPaused(false)
        }
      }}
    >
      <div
        ref={regionRef}
        tabIndex={0}
        role="region"
        aria-roledescription="carousel"
        aria-label="Builder voices"
        className="outline-none focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:ring-inset"
      >
        <CardContent className="grid gap-8 pt-6 md:grid-cols-[220px_1fr] md:items-stretch">
          <div className="flex flex-col">
            {/* Stack tags so the tallest badge reserves height — no shift on change */}
            <div className="grid">
              {stories.map((story, i) => (
                <div
                  key={story.tag}
                  className={cn(
                    'col-start-1 row-start-1 transition-opacity duration-300',
                    i === index ? 'opacity-100' : 'pointer-events-none opacity-0',
                  )}
                  aria-hidden={i !== index}
                >
                  <Badge tone="brand">{story.tag}</Badge>
                </div>
              ))}
            </div>

            <div className="mt-8 flex flex-1 flex-col justify-between gap-6">
              <div
                className="flex gap-2"
                role="tablist"
                aria-label="Select builder voice"
              >
                {stories.map((story, i) => (
                  <button
                    key={story.name}
                    type="button"
                    role="tab"
                    aria-selected={i === index}
                    aria-label={`${story.name}, slide ${i + 1} of ${stories.length}`}
                    onClick={() => goTo(i)}
                    className={cn(
                      'group relative h-8 cursor-pointer rounded-[6px] px-1 transition-colors',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50',
                    )}
                  >
                    <span
                      className={cn(
                        'block h-1 w-8 overflow-hidden rounded-full bg-neutral-quaternary transition-colors group-hover:bg-border-strong',
                        i === index && 'bg-brand/35',
                      )}
                    >
                      {i === index && (
                        <span
                          key={`${index}-${paused}`}
                          className="block h-full rounded-full bg-brand"
                          style={{
                            width: paused ? '100%' : '0%',
                            animation: paused
                              ? undefined
                              : `story-progress ${STORY_INTERVAL_MS}ms linear forwards`,
                          }}
                        />
                      )}
                    </span>
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-label="Previous story"
                  onClick={goPrev}
                  className="size-9 px-0 hover:border-brand/40 hover:text-brand"
                >
                  <ArrowLeft className="size-4" aria-hidden />
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-label="Next story"
                  onClick={goNext}
                  className="size-9 px-0 hover:border-brand/40 hover:text-brand"
                >
                  <ArrowRight className="size-4" aria-hidden />
                </Button>
                <p className="ml-1 font-mono text-[11px] text-fg-disabled" aria-live="polite">
                  {String(index + 1).padStart(2, '0')} / {String(stories.length).padStart(2, '0')}
                </p>
              </div>
            </div>
          </div>

          {/* Grid stack: all quotes occupy one cell → height = tallest quote */}
          <div className="grid min-h-[200px]">
            {stories.map((story, i) => (
              <blockquote
                key={story.name}
                className={cn(
                  'col-start-1 row-start-1 flex flex-col justify-center transition-opacity duration-300',
                  i === index ? 'opacity-100' : 'pointer-events-none opacity-0',
                )}
                aria-hidden={i !== index}
              >
                <p className="text-xl font-medium leading-relaxed tracking-tight text-fg md:text-2xl">
                  “{story.quote}”
                </p>
                <footer className="mt-6">
                  <p className="font-medium text-fg">{story.name}</p>
                  <p className="font-mono text-xs text-fg-soft">{story.role}</p>
                </footer>
              </blockquote>
            ))}
          </div>
        </CardContent>
      </div>
    </Card>
  )
}
