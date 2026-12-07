import type { WalletConfigResponse } from '@broke-agent/server'
import { apiFetch } from './apiClient'

export function fetchWalletConfig() {
  return apiFetch<WalletConfigResponse>('/api/wallet/config')
}

export function fetchWalletHealth() {
  return apiFetch<{ ok: boolean; service: string; asOf: string }>('/api/wallet/health')
}
