import { SettingsAllocationTab } from './SettingsAllocationTab'
import { SettingsListenTab } from './SettingsListenTab'
import type { SettingsTab } from '../../data/dashboardNav'

export function SettingsPanel({ tab }: { tab: SettingsTab }) {
  return (
    <div className="flex h-full min-h-0 flex-1 flex-col" data-tour="settings">
      <div className="flex min-h-0 flex-1 flex-col">
        {tab === 'preferences' ? (
          <SettingsListenTab />
        ) : (
          <SettingsAllocationTab />
        )}
      </div>
    </div>
  )
}
