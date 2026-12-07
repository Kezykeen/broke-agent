import type {
  X402PayKind,
  X402PayRequest,
  X402PayResponse,
  X402StatusResponse,
} from '@broke-agent/server'
import { apiFetch } from './apiClient'

export function fetchX402Status() {
  return apiFetch<X402StatusResponse>('/api/x402/status')
}

export function postX402Pay(body: X402PayRequest) {
  return apiFetch<X402PayResponse>('/api/x402/pay', {
    method: 'POST',
    body: JSON.stringify(body),
  })
}

export type { X402PayKind, X402PayRequest, X402PayResponse, X402StatusResponse }
