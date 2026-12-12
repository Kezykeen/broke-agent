import {
  ArrowLeftRight,
  LayoutDashboard,
  Layers,
  Lightbulb,
  PieChart,
  Radio,
  Settings,
  ShieldCheck,
} from 'lucide-react'

export const APP_SECTIONS = [
  'overview',
  'approvals',
  'decisions',
  'plans',
  'portfolio',
  // Old name for Portfolio: /app/wallet redirects there.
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
  { id: 'decisions' as const, label: 'Decisions', icon: Lightbulb },
  { id: 'execution' as const, label: 'Trades', icon: ArrowLeftRight },
  { id: 'plans' as const, label: 'Plans', icon: Layers },
  { id: 'portfolio' as const, label: 'Portfolio', icon: PieChart },
  { id: 'settings' as const, label: 'Settings', icon: Settings },
]

/** Shown only to wallets in ADMIN_WALLETS (packages/server/src/adminWallets.ts). */
export const adminNavItem = { id: 'admin' as const, label: 'Admin', icon: ShieldCheck }

/**
 * The machine's working: shown only to admins, as tabs on the Admin page.
 * Their old /app/<section> links send admins to that tab and everyone else to Overview.
 */
export const adminAgentTabs = [
  { section: 'signals' as const, tab: 'ideas' as const, label: 'Ideas' },
  { section: 'research' as const, tab: 'research' as const, label: 'Research' },
  { section: 'listening' as const, tab: 'news' as const, label: 'News' },
]

export type AdminAgentSection = (typeof adminAgentTabs)[number]['section']

export function isAdminAgentSection(section: AppSection): section is AdminAgentSection {
  return adminAgentTabs.some((t) => t.section === section)
}

export function adminTabPath(tab: string): string {
  return `/app/admin?tab=${tab}`
}

export const statusTone = {
  Settled: 'success',
  Pending: 'warning',
  Blocked: 'danger',
  confirmed: 'success',
  created: 'warning',
  rejected: 'danger',
  failed: 'danger',
} as const
