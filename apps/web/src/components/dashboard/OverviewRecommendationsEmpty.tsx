import { Button } from '../ui/Button'

const STAGES: Array<{
  id: string
  label: string
  done?: boolean
  active?: boolean
}> = [
  { id: 'listen', label: 'Listen', done: true },
  { id: 'score', label: 'Score', active: true },
  { id: 'propose', label: 'Propose' },
  { id: 'approve', label: 'You approve' },
]

export function OverviewRecommendationsEmpty({
  onOpenIdeas,
}: {
  onOpenIdeas?: () => void
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-1 flex-col justify-center">
        <p className="text-sm font-medium text-fg">Waiting on the score gate</p>
        <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-fg-soft">
          Research and news still need to clear before the agent proposes a buy
          or sell here.
        </p>
        {onOpenIdeas ? (
          <Button
            size="sm"
            variant="outline"
            className="mt-4 w-fit"
            onClick={onOpenIdeas}
          >
            See decisions
          </Button>
        ) : null}
      </div>

      <ol className="mt-6 grid grid-cols-4 gap-2 border-t border-border pt-4">
        {STAGES.map((stage) => (
          <li key={stage.id} className="flex flex-col gap-1.5">
            <span
              className={
                stage.active
                  ? 'h-px w-full bg-brand'
                  : stage.done
                    ? 'h-px w-full bg-brand/40'
                    : 'h-px w-full bg-border'
              }
              aria-hidden
            />
            <span
              className={
                stage.active
                  ? 'font-mono text-[10px] uppercase tracking-wider text-brand'
                  : stage.done
                    ? 'font-mono text-[10px] uppercase tracking-wider text-fg-soft'
                    : 'font-mono text-[10px] uppercase tracking-wider text-fg-disabled'
              }
            >
              {stage.label}
            </span>
          </li>
        ))}
      </ol>
    </div>
  )
}
