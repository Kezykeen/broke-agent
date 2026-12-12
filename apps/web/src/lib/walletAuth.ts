import { buildAuthMessage } from '@broke-agent/server/auth'

type ProviderLike = {
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>
}

type AuthSession = {
  address: string
  timestamp: number
  signature: `0x${string}`
}

export type WalletAuthHeaderMap = Record<string, string>

export type WalletAuthOptions = {
  /**
   * When false, never call personal_sign — return a cached signature or throw
   * `WalletAuthRequiredError`. Background polls must use this so Base Account
   * does not open a Coinbase popup without a user gesture.
   */
  interactive?: boolean
}

/** Thrown when a background call needs a fresh signature. Do not prompt. */
export class WalletAuthRequiredError extends Error {
  override name = 'WalletAuthRequiredError'
  constructor(message = 'Wallet session expired — confirm in wallet on your next action') {
    super(message)
  }
}

const STORAGE_KEY = 'broke-agent.wallet-auth.v1'
const LOGIN_INTENT_KEY = 'broke-agent.wallet-login-intent'
/**
 * The server accepts a signature for 15 minutes. Stop sending it a minute
 * early so a cached signature cannot be reused after the server rejects it.
 * Ongoing access uses the HttpOnly session cookie instead.
 */
const CLIENT_REUSE_SEC = 14 * 60

/** Remember that this connect click should finish with a sign-in. */
export function markWalletLoginIntent(): void {
  try {
    sessionStorage.setItem(LOGIN_INTENT_KEY, '1')
  } catch {
    /* private mode */
  }
}

export function hasWalletLoginIntent(): boolean {
  try {
    return sessionStorage.getItem(LOGIN_INTENT_KEY) === '1'
  } catch {
    return false
  }
}

export function clearWalletLoginIntent(): void {
  try {
    sessionStorage.removeItem(LOGIN_INTENT_KEY)
  } catch {
    /* private mode */
  }
}

let memory: AuthSession | null = null
let signing: Promise<WalletAuthHeaderMap> | null = null

function readStorage(): AuthSession | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY) ?? sessionStorage.getItem(STORAGE_KEY)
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
    if (!session) {
      localStorage.removeItem(STORAGE_KEY)
      sessionStorage.removeItem(STORAGE_KEY)
    } else {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(session))
      sessionStorage.removeItem(STORAGE_KEY)
    }
  } catch {
    /* private mode / quota */
  }
}

function isFresh(session: AuthSession, address: string, nowSec: number) {
  return (
    session.address === address &&
    nowSec - session.timestamp < CLIENT_REUSE_SEC &&
    session.timestamp - nowSec < 60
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
  if (memory && memory.address === address) memory = null
  return null
}

function headersFrom(session: AuthSession): WalletAuthHeaderMap {
  return {
    'x-broke-address': session.address,
    'x-broke-timestamp': String(session.timestamp),
    'x-broke-signature': session.signature,
  }
}

/** Clear cached signature (wallet switch / disconnect). */
export function clearWalletAuth(): void {
  memory = null
  writeStorage(null)
  clearWalletLoginIntent()
}

/** Signature headers the server will still accept, or null. Never opens a wallet popup. */
export function peekWalletAuthHeaders(address: string): WalletAuthHeaderMap | null {
  const hit = cachedFor(address.toLowerCase())
  return hit ? headersFrom(hit) : null
}

/**
 * personal_sign a short-lived Broke-Agent API auth message.
 * Reuses a signature only while the server still accepts it.
 * Pass `{ interactive: false }` from background polls.
 */
export async function getWalletAuthHeaders(
  address: string,
  provider: ProviderLike,
  options: WalletAuthOptions = {},
): Promise<WalletAuthHeaderMap> {
  const interactive = options.interactive !== false
  const addr = address.toLowerCase()
  const hit = cachedFor(addr)
  if (hit) return headersFrom(hit)

  if (!interactive) {
    throw new WalletAuthRequiredError()
  }

  if (signing) return signing

  signing = (async () => {
    const timestamp = Math.floor(Date.now() / 1000)
    const message = buildAuthMessage(addr, timestamp)
    const signature = (await provider.request({
      method: 'personal_sign',
      params: [message, addr],
    })) as `0x${string}`

    const session: AuthSession = { address: addr, timestamp, signature }
    memory = session
    writeStorage(session)
    return headersFrom(session)
  })().finally(() => {
    signing = null
  })

  return signing
}
