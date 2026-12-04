import { Check } from 'lucide-react'

export function CompareCell({ value }: { value: boolean | string }) {
  if (typeof value === 'string') {
    return <span className="font-mono text-xs text-mono">{value}</span>
  }
  return value ? (
    <Check className="mx-auto size-4 text-brand" aria-label="Included" />
  ) : (
    <span className="text-fg-disabled">—</span>
  )
}
