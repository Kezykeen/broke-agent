import { Card, CardContent, CardHeader, CardTitle } from '../ui/Card'

export function PlaceholderPanel({
  title,
  note,
}: {
  title: string
  note?: string
}) {
  return (
    <Card className="animate-fade-up">
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent>
        <p className="text-sm text-fg-soft">
          {note ??
            'This view is ready for live feeds. Head back to Overview for the full snapshot.'}
        </p>
        <div className="mt-6 grid gap-3 sm:grid-cols-3">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-24 rounded-[10px] border border-dashed border-border bg-surface-sunken"
            />
          ))}
        </div>
      </CardContent>
    </Card>
  )
}
