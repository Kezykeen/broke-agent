export function LiveDot({ label = 'Agent live' }: { label?: string }) {
  return (
    <span className="inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-wider text-brand">
      <span className="relative flex size-2">
        <span className="absolute inset-0 animate-pulse-live rounded-full bg-brand" />
        <span className="relative size-2 rounded-full bg-brand" />
      </span>
      {label}
    </span>
  )
}
