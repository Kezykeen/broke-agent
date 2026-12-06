import { LayoutDashboard, Radio, Settings, Wallet } from 'lucide-react'

export const navMain = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'signals', label: 'Ideas', icon: Radio },
  { id: 'wallet', label: 'Wallet', icon: Wallet },
  { id: 'settings', label: 'Settings', icon: Settings },
]

export const analyticsChildren = [
  { id: 'research', label: 'Research' },
  { id: 'listening', label: 'News' },
  { id: 'execution', label: 'Trades' },
]

export const statusTone = {
  Settled: 'success',
  Pending: 'warning',
  Blocked: 'danger',
} as const
