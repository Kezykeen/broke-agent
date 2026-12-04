export function IntegrationMark({ name, role }: { name: string; role: string }) {
  return (
    <span className="inline-flex shrink-0 items-baseline gap-2 px-1">
      <span className="font-mono text-[12px] font-medium uppercase tracking-[0.18em] text-fg-soft transition-colors group-hover/item:text-fg">
        {name}
      </span>
      <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-fg-disabled">
        {role}
      </span>
    </span>
  )
}
