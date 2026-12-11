import {
  LayoutDashboard,
  Layers,
  Radio,
  Settings,
  ShieldCheck,
  Wallet,
} from 'lucide-react'

export const APP_SECTIONS = [
  'overview',
  'approvals',
  'plans',
  'wallet',
  'settings',
  'signals',
  'execution',
  'research',
  'listening',
  'admin',
] as const

export type AppSection = (typeof APP_SECTIONS)[number]

export function isAppSection(value: string | undefined): value is AppSection {
  return Boolean(value && (APP_SECTIONS as readonly string[]).includes(value))
}

export const SETTINGS_TABS = ['preferences', 'allocation'] as const
export type SettingsTab = (typeof SETTINGS_TABS)[number]

export function isSettingsTab(value: string | undefined): value is SettingsTab {
  return Boolean(value && (SETTINGS_TABS as readonly string[]).includes(value))
}

export function settingsPath(tab: SettingsTab = 'preferences'): string {
  return `/app/settings/${tab}`
}

/** Plan list or a specific plan detail. */
export function planPath(planId?: string): string {
  return planId ? `/app/plans/${planId}` : '/app/plans'
}

export function appPath(section: AppSection = 'overview'): string {
  if (section === 'settings') return settingsPath('preferences')
  return section === 'overview' ? '/app/overview' : `/app/${section}`
}

export const settingsChildren = [
  { id: 'preferences' as const, label: 'Preferences' },
  { id: 'allocation' as const, label: 'Allocations' },
]

export const navMain = [
  { id: 'overview' as const, label: 'Overview', icon: LayoutDashboard },
  { id: 'approvals' as const, label: 'Approvals', icon: Radio },
  { id: 'plans' as const, label: 'Plans', icon: Layers },
  { id: 'wallet' as const, label: 'Wallet', icon: Wallet },
  { id: 'settings' as const, label: 'Settings', icon: Settings },
]

/** Shown only to wallets in ADMIN_WALLETS (packages/server/src/adminWallets.ts). */
export const adminNavItem = { id: 'admin' as const, label: 'Admin', icon: ShieldCheck }

export const analyticsChildren = [
  { id: 'signals' as const, label: 'Ideas' },
  { id: 'execution' as const, label: 'Trades' },
  { id: 'research' as const, label: 'Research' },
  { id: 'listening' as const, label: 'News' },
]

export const statusTone = {
  Settled: 'success',
  Pending: 'warning',
  Blocked: 'danger',
  confirmed: 'success',
  created: 'warning',
  rejected: 'danger',
  failed: 'danger',
} as const
