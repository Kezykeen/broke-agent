import { useState } from 'react'
import { PieChart, Radio } from 'lucide-react'
import { cn } from '../../lib/cn'
import { SettingsAllocationTab } from './SettingsAllocationTab'
import { SettingsListenTab } from './SettingsListenTab'

type SettingsTab = 'preferences' | 'allocation'

const TABS: {
  id: SettingsTab
  label: string
  hint: string
  icon: typeof Radio
}[] = [
  {
    id: 'preferences',
    label: 'Preferences',
    hint: 'Listen list',
    icon: Radio,
  },
  {
    id: 'allocation',
    label: 'Allocations',
    hint: 'Target weights',
    icon: PieChart,
  },
]

export function SettingsPanel() {
  const [tab, setTab] = useState<SettingsTab>('preferences')

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col gap-3">
      <div
        className="grid shrink-0 grid-cols-2 gap-1 rounded-[10px] border border-border bg-surface p-1"
        role="tablist"
        aria-label="Settings sections"
      >
        {TABS.map((item) => {
          const active = tab === item.id
          const Icon = item.icon
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(item.id)}
              className={cn(
                'relative flex items-center gap-2.5 rounded-[8px] px-2.5 py-2 text-left transition-[background,color,box-shadow] duration-200',
                active
                  ? 'bg-brand-softest text-fg ring-1 ring-border-brand/50'
                  : 'text-fg-soft hover:bg-surface-sunken/60 hover:text-fg',
              )}
            >
              <span
                className={cn(
                  'grid size-7 shrink-0 place-items-center rounded-[7px] border transition-colors duration-200',
                  active
                    ? 'border-brand/35 bg-[color-mix(in_srgb,var(--brand)_22%,var(--bg))] text-brand'
                    : 'border-border bg-bg text-fg-disabled',
                )}
              >
                <Icon className="size-3.5" aria-hidden />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-medium tracking-tight">
                  {item.label}
                </span>
                <span className="block font-mono text-[9px] uppercase tracking-wider text-fg-disabled">
                  {item.hint}
                </span>
              </span>
            </button>
          )
        })}
      </div>

      <div className="flex min-h-0 flex-1 flex-col" role="tabpanel">
        {tab === 'preferences' ? (
          <SettingsListenTab />
        ) : (
          <SettingsAllocationTab />
        )}
      </div>
    </div>
  )
}
