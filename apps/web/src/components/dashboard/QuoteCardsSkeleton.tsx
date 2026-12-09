import { Card, CardContent } from '../ui/Card'
import { Skeleton } from '../ui/Skeleton'

/** Matches live quote strip cards (symbol · change · price · market state). */
export function QuoteCardsSkeleton({ count = 4 }: { count?: number }) {
  const n = Math.min(Math.max(count, 1), 5)
  return (
    <div
      className="grid gap-2"
      style={{
        gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))`,
      }}
      role="status"
      aria-label="Loading live prices"
    >
      {Array.from({ length: n }, (_, i) => (
        <Card key={i} className="min-w-0">
          <CardContent className="pt-4 pb-4">
            <div className="flex items-center justify-between gap-1.5">
              <Skeleton className="h-4 w-12" />
              <Skeleton className="h-5 w-11 rounded-[6px]" />
            </div>
            <Skeleton className="mt-2 h-6 w-[4.5rem] sm:h-7" />
            <Skeleton className="mt-2 h-2.5 w-14" />
          </CardContent>
        </Card>
      ))}
    </div>
  )
}
