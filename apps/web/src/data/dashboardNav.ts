import { LayoutDashboard, Radio, Settings, ShieldCheck, Wallet } from 'lucide-react'

export const APP_SECTIONS = [
  'overview',
  'approvals',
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

export function appPath(section: AppSection = 'overview'): string {
  return section === 'overview' ? '/app/overview' : `/app/${section}`
}

export const navMain = [
  { id: 'overview' as const, label: 'Overview', icon: LayoutDashboard },
  { id: 'approvals' as const, label: 'Approvals', icon: Radio },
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
