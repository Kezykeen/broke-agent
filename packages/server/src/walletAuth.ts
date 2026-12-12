import { createPublicClient, http, verifyMessage } from 'viem'
import { base, baseSepolia } from 'viem/chains'
import { appNetwork, rpcUrl } from './config.ts'

const AUTH_TTL_SEC = 15 * 60
const DOMAIN = 'Broke-Agent'

/** EOA ecrecover + ERC-1271 (Base Account smart wallets). */
async function verifyWalletSignature(input: {
  address: `0x${string}`
  message: string
  signature: `0x${string}`
}): Promise<boolean> {
  try {
    if (
      await verifyMessage({
        address: input.address,
        message: input.message,
        signature: input.signature,
      })
    ) {
      return true
    }
  } catch {
    /* fall through to on-chain ERC-1271 */
  }

  try {
    const chain = appNetwork() === 'base' ? base : baseSepolia
    const client = createPublicClient({
      chain,
      transport: http(rpcUrl()),
    })
    return await client.verifyMessage({
      address: input.address,
      message: input.message,
      signature: input.signature,
    })
  } catch {
    return false
  }
}

export type WalletAuthHeaders = {
  address?: string
  timestamp?: string
  signature?: string
}

export function authHeadersFrom(
  headers: Record<string, string | string[] | undefined>,
): WalletAuthHeaders {
  const get = (name: string) => {
    const v = headers[name] ?? headers[name.toLowerCase()]
    return Array.isArray(v) ? v[0] : v
  }
  return {
    address: get('x-broke-address'),
    timestamp: get('x-broke-timestamp'),
    signature: get('x-broke-signature'),
  }
}

/** Canonical message the browser must personal_sign. */
export function buildAuthMessage(address: string, timestampSec: number): string {
  const exp = timestampSec + AUTH_TTL_SEC
  return [
    `${DOMAIN} API access`,
    `Address: ${address.toLowerCase()}`,
    `Issued At: ${timestampSec}`,
    `Expires At: ${exp}`,
  ].join('\n')
}

/**
 * Verify wallet ownership for book/x402 routes.
 * Requires x-broke-address, x-broke-timestamp, x-broke-signature.
 */
export async function requireWalletSignature(
  headers: Record<string, string | string[] | undefined>,
  expectedAddress?: string,
): Promise<{ address: string } | { error: string; status: number }> {
  const { address, timestamp, signature } = authHeadersFrom(headers)
  if (!address || !timestamp || !signature) {
    return {
      status: 401,
      error:
        'Missing wallet auth headers (x-broke-address, x-broke-timestamp, x-broke-signature)',
    }
  }
  const addr = address.trim().toLowerCase()
  if (!/^0x[a-f0-9]{40}$/.test(addr)) {
    return { status: 401, error: 'Invalid wallet address' }
  }
  if (expectedAddress && expectedAddress.toLowerCase() !== addr) {
    return { status: 403, error: 'Auth address does not match requested userId' }
  }

  const ts = Number(timestamp)
  if (!Number.isFinite(ts)) {
    return { status: 401, error: 'Invalid auth timestamp' }
  }
  const now = Math.floor(Date.now() / 1000)
  if (Math.abs(now - ts) > AUTH_TTL_SEC) {
    return { status: 401, error: 'Auth signature expired — resign and retry' }
  }

  const message = buildAuthMessage(addr, ts)
  const ok = await verifyWalletSignature({
    address: addr as `0x${string}`,
    message,
    signature: signature as `0x${string}`,
  })
  if (!ok) {
    return { status: 401, error: 'Invalid wallet signature' }
  }
  return { address: addr }
}

export async function requireWalletAuth(
  headers: Record<string, string | string[] | undefined>,
  expectedAddress?: string,
): Promise<{ address: string } | { error: string; status: number }> {
  return requireWalletSignature(headers, expectedAddress)
}

export { AUTH_TTL_SEC, DOMAIN }
