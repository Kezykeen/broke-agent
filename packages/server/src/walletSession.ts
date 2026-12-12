import { createHmac, timingSafeEqual } from 'node:crypto'
import { requireWalletSignature } from './walletAuth.ts'
import type { ApiResult } from './types.ts'

const COOKIE = 'broke_session'
const SESSION_SEC = 7 * 24 * 60 * 60

function secret(): string {
  return (
    process.env.AUTH_SESSION_SECRET?.trim() ||
    process.env.POSTGRES_URL?.trim() ||
    'broke-agent-dev-session'
  )
}

function mac(payload: string): string {
  return createHmac('sha256', secret()).update(payload).digest('hex')
}

function cookieHeader(value: string, maxAge: number): string {
  const secure = process.env.VERCEL ? '; Secure' : ''
  return `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`
}

export function mintWalletSession(address: string): string {
  const exp = Math.floor(Date.now() / 1000) + SESSION_SEC
  const payload = `${address.toLowerCase()}.${exp}`
  return cookieHeader(`${payload}.${mac(payload)}`, SESSION_SEC)
}

export function clearWalletSessionCookie(): string {
  return cookieHeader('', 0)
}

function readCookie(
  headers: Record<string, string | string[] | undefined>,
): string | null {
  const raw = headers.cookie ?? headers.Cookie
  const text = Array.isArray(raw) ? raw.join('; ') : raw
  if (!text) return null
  for (const part of text.split(';')) {
    const trimmed = part.trim()
    if (!trimmed.startsWith(`${COOKIE}=`)) continue
    return trimmed.slice(COOKIE.length + 1)
  }
  return null
}

/**
 * Accept a signed session cookie for this wallet, otherwise verify the
 * short-lived personal_sign headers.
 */
export async function requireWalletAuth(
  headers: Record<string, string | string[] | undefined>,
  expectedAddress?: string,
): Promise<{ address: string } | { error: string; status: number }> {
  const session = walletSessionAddress(headers)
  if (session && (!expectedAddress || session === expectedAddress.toLowerCase())) {
    return { address: session }
  }
  return requireWalletSignature(headers, expectedAddress)
}

/** Wallet address from a still-valid session cookie, or null. */
export function walletSessionAddress(
  headers: Record<string, string | string[] | undefined>,
): string | null {
  const token = readCookie(headers)
  if (!token) return null
  const parts = token.split('.')
  if (parts.length !== 3) return null
  const [address, expRaw, sig] = parts
  if (!address || !expRaw || !sig) return null
  const exp = Number(expRaw)
  if (!/^0x[a-f0-9]{40}$/.test(address) || !Number.isFinite(exp)) return null
  if (exp <= Math.floor(Date.now() / 1000)) return null
  const expected = mac(`${address}.${expRaw}`)
  const a = Buffer.from(sig)
  const b = Buffer.from(expected)
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null
  return address
}

export async function handleWalletSession(
  method: string,
  headers?: Record<string, string | string[] | undefined>,
): Promise<ApiResult> {
  if (method === 'DELETE') {
    return {
      status: 200,
      body: { ok: true },
      headers: { 'set-cookie': clearWalletSessionCookie() },
    }
  }
  if (method !== 'POST') {
    return { status: 405, body: { error: 'method not allowed' } }
  }
  const auth = await requireWalletSignature(headers ?? {})
  if ('error' in auth) {
    return { status: auth.status, body: { error: auth.error, code: 'AUTH' } }
  }
  return {
    status: 200,
    body: { ok: true, address: auth.address },
    headers: { 'set-cookie': mintWalletSession(auth.address) },
  }
}
