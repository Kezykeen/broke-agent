import type { ReactNode } from 'react'
import type { Bucket } from '@broke-agent/contracts'
import {
  AUTO_OPTIONS,
  RISK_OPTIONS,
  type AutomationOption,
  type RiskOption,
} from '../../data/walletPlanOptions'
import { cn } from '../../lib/cn'

export function PlanPolicyPicker({
  risk,
  automation,
  disabled = false,
  onRiskChange,
  onAutomationChange,
}: {
  risk: Bucket['risk']
  automation: Bucket['automation']
  disabled?: boolean
  onRiskChange: (value: Bucket['risk']) => void
  onAutomationChange: (value: Bucket['automation']) => void
}) {
  const riskOpt = RISK_OPTIONS.find((o) => o.value === risk) ?? RISK_OPTIONS[1]!
  const autoOpt =
    AUTO_OPTIONS.find((o) => o.value === automation) ?? AUTO_OPTIONS[1]!

  return (
    <div className="space-y-5">
      <PolicySection
        eyebrow="Risk"
        title="How hard should conviction push?"
        selected={riskOpt}
      >
        <div className="grid gap-2 sm:grid-cols-3">
          {RISK_OPTIONS.map((option) => (
            <RiskCard
              key={option.value}
              option={option}
              selected={option.value === risk}
              disabled={disabled}
              onSelect={() => onRiskChange(option.value)}
            />
          ))}
        </div>
      </PolicySection>

      <PolicySection
        eyebrow="Automation"
        title="Who presses the trade button?"
        selected={autoOpt}
      >
        <div className="grid gap-2 sm:grid-cols-3">
          {AUTO_OPTIONS.map((option) => (
            <AutomationCard
              key={option.value}
              option={option}
              selected={option.value === automation}
              disabled={disabled}
              onSelect={() => onAutomationChange(option.value)}
            />
          ))}
        </div>
      </PolicySection>
    </div>
  )
}

function PolicySection({
  eyebrow,
  title,
  selected,
  children,
}: {
  eyebrow: string
  title: string
  selected: { label: string; detail: string }
  children: ReactNode
}) {
  return (
    <section className="space-y-3">
      <div className="space-y-1">
        <p className="font-mono text-[11px] uppercase tracking-wider text-fg-soft">
          {eyebrow}
        </p>
        <div className="flex flex-wrap items-end justify-between gap-2">
          <h3 className="text-sm font-medium tracking-tight text-fg">{title}</h3>
          <p className="font-mono text-[11px] text-brand">{selected.label}</p>
        </div>
        <p className="max-w-2xl text-xs leading-relaxed text-fg-soft transition-opacity duration-200">
          {selected.detail}
        </p>
      </div>
      {children}
    </section>
  )
}

function RiskCard({
  option,
  selected,
  disabled,
  onSelect,
}: {
  option: RiskOption
  selected: boolean
  disabled?: boolean
  onSelect: () => void
}) {
  return (
    <PolicyCard
      selected={selected}
      disabled={disabled}
      onSelect={onSelect}
      label={option.label}
      summary={option.summary}
      stats={option.stats}
    >
      <div
        className="mt-3 h-1.5 overflow-hidden rounded-full bg-[color-mix(in_srgb,var(--fg)_8%,transparent)]"
        aria-hidden
      >
        <div
          className={cn(
            'h-full rounded-full transition-[width,background-color] duration-300 ease-out',
            selected ? 'bg-brand' : 'bg-fg-disabled',
          )}
          style={{ width: `${Math.round(option.intensity * 100)}%` }}
        />
      </div>
    </PolicyCard>
  )
}

function AutomationCard({
  option,
  selected,
  disabled,
  onSelect,
}: {
  option: AutomationOption
  selected: boolean
  disabled?: boolean
  onSelect: () => void
}) {
  return (
    <PolicyCard
      selected={selected}
      disabled={disabled}
      onSelect={onSelect}
      label={option.label}
      summary={option.summary}
      stats={option.stats}
    />
  )
}

function PolicyCard({
  selected,
  disabled,
  onSelect,
  label,
  summary,
  stats,
  children,
}: {
  selected: boolean
  disabled?: boolean
  onSelect: () => void
  label: string
  summary: string
  stats: { label: string; value: string }[]
  children?: ReactNode
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      aria-pressed={selected}
      onClick={onSelect}
      className={cn(
        'group/card flex h-full flex-col rounded-[12px] border px-3.5 py-3 text-left transition-[border-color,background-color,transform] duration-200 ease-out',
        'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand',
        'disabled:cursor-not-allowed disabled:opacity-45',
        selected
          ? 'border-brand bg-brand-soft/35'
          : 'border-border bg-surface-sunken/35 hover:border-border-strong hover:bg-surface-sunken/70 active:scale-[0.99]',
      )}
    >
      <span
        className={cn(
          'font-mono text-[13px] font-semibold tracking-tight',
          selected ? 'text-brand' : 'text-fg',
        )}
      >
        {label}
      </span>
      <span className="mt-1 text-[12px] leading-snug text-fg-soft">
        {summary}
      </span>
      {children}
      <span className="mt-3 flex flex-wrap gap-1.5">
        {stats.map((stat) => (
          <span
            key={stat.label}
            className={cn(
              'rounded-[6px] border px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wide',
              selected
                ? 'border-brand/40 bg-bg/40 text-fg'
                : 'border-border bg-bg/50 text-fg-soft',
            )}
          >
            <span className="text-fg-disabled">{stat.label}</span>{' '}
            <span className="text-fg">{stat.value}</span>
          </span>
        ))}
      </span>
    </button>
  )
}
