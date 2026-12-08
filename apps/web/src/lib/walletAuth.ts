import { buildAuthMessage } from '@broke-agent/server/auth'

type ProviderLike = {
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>
}

type AuthSession = {
  address: string
  timestamp: number
  signature: `0x${string}`
}

const STORAGE_KEY = 'broke-agent.wallet-auth.v1'
/** Resign a couple minutes before the 15m server TTL. */
const CLIENT_REUSE_SEC = 13 * 60

let memory: AuthSession | null = null

function readStorage(): AuthSession | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as AuthSession
    if (
      typeof parsed?.address !== 'string' ||
      typeof parsed?.timestamp !== 'number' ||
      typeof parsed?.signature !== 'string'
    ) {
      return null
    }
    return parsed
  } catch {
    return null
  }
}

function writeStorage(session: AuthSession | null) {
  try {
    if (!session) sessionStorage.removeItem(STORAGE_KEY)
    else sessionStorage.setItem(STORAGE_KEY, JSON.stringify(session))
  } catch {
    /* private mode / quota */
  }
}

function isFresh(session: AuthSession, address: string, nowSec: number) {
  return (
    session.address === address &&
    nowSec - session.timestamp < CLIENT_REUSE_SEC
  )
}

function cachedFor(address: string): AuthSession | null {
  const now = Math.floor(Date.now() / 1000)
  if (memory && isFresh(memory, address, now)) return memory
  const stored = readStorage()
  if (stored && isFresh(stored, address, now)) {
    memory = stored
    return stored
  }
  return null
}

/** Clear cached signature (wallet switch / disconnect). */
export function clearWalletAuth(): void {
  memory = null
  writeStorage(null)
}

/**
 * personal_sign a short-lived Broke-Agent API auth message.
 * Reuses memory + sessionStorage until ~2 minutes before expiry —
 * market/balance refreshes never need this; only book/API calls do.
 */
export async function getWalletAuthHeaders(
  address: string,
  provider: ProviderLike,
): Promise<Record<string, string>> {
  const addr = address.toLowerCase()
  const hit = cachedFor(addr)
  if (hit) {
    return {
      'x-broke-address': hit.address,
      'x-broke-timestamp': String(hit.timestamp),
      'x-broke-signature': hit.signature,
    }
  }

  const timestamp = Math.floor(Date.now() / 1000)
  const message = buildAuthMessage(addr, timestamp)
  const signature = (await provider.request({
    method: 'personal_sign',
    params: [message, addr],
  })) as `0x${string}`

  const session: AuthSession = { address: addr, timestamp, signature }
  memory = session
  writeStorage(session)

  return {
    'x-broke-address': addr,
    'x-broke-timestamp': String(timestamp),
    'x-broke-signature': signature,
  }
}
