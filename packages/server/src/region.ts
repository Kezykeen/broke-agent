// Location-based access: people in blocked countries cannot create plans or give a
// plan a spend limit. The country comes from the request's IP, as Vercel's edge
// reports it (x-vercel-ip-country). Requests with no country (local dev) are allowed.

type Headers = Record<string, string | string[] | undefined>

/** The US and its territories by default; override with PLAN_BLOCKED_COUNTRIES="US,PR,…" (empty: none). */
const DEFAULT_BLOCKED = 'US,PR,GU,VI,AS,MP,UM'

export const REGION_BLOCKED_CODE = 'REGION_BLOCKED'
export const REGION_BLOCKED_MESSAGE =
  "Plans aren't available in your location. People in the United States can't create a plan or set a spend limit."

export function blockedCountries(env: Record<string, string | undefined> = process.env): Set<string> {
  const raw = env.PLAN_BLOCKED_COUNTRIES ?? DEFAULT_BLOCKED
  return new Set(raw.split(',').map((c) => c.trim().toUpperCase()).filter(Boolean))
}

export function requestCountry(headers: Headers): string | null {
  const raw = headers['x-vercel-ip-country']
  const value = (Array.isArray(raw) ? raw[0] : raw)?.trim().toUpperCase()
  return value && /^[A-Z]{2}$/.test(value) ? value : null
}

export type RegionCheck = { country: string | null; blocked: boolean }

export function regionCheck(headers: Headers, env?: Record<string, string | undefined>): RegionCheck {
  const country = requestCountry(headers)
  return { country, blocked: country != null && blockedCountries(env).has(country) }
}

type PlanLike = { id?: unknown; status?: unknown; permission?: { usdcCap?: unknown } | null }
type BookLike = {
  bucket?: unknown
  buckets?: unknown
  spendByBucket?: unknown
  spendPermission?: unknown
}

function plansOf(book: BookLike): PlanLike[] {
  const list = Array.isArray(book.buckets) ? (book.buckets as PlanLike[]) : []
  const open = book.bucket && typeof book.bucket === 'object' ? [book.bucket as PlanLike] : []
  return [...list, ...open].filter((p) => p && typeof p.id === 'string')
}

/** The default plan every new wallet gets: paused, with no spend limit. */
function isPlaceholder(p: PlanLike): boolean {
  const cap = p.permission?.usdcCap
  const zero = cap == null || cap === 0n || cap === 0 || cap === '0' ||
    (typeof cap === 'object' && (cap as { __bigint?: string }).__bigint === '0')
  return p.status === 'paused' && zero
}

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null, big) === JSON.stringify(b ?? null, big)
const big = (_k: string, v: unknown) => (typeof v === 'bigint' ? v.toString() : v)

/**
 * Why a save would create a plan or give one a spend limit, or null if it does neither.
 * New wallets may save the default placeholder plan, so the rest of the app still works.
 */
export function planCreationIn(existing: BookLike | null, next: BookLike): string | null {
  const before = new Set(plansOf(existing ?? {}).map((p) => p.id as string))
  for (const p of plansOf(next)) {
    if (before.has(p.id as string)) continue
    if (existing || !isPlaceholder(p)) return 'creates a plan'
  }
  const prevSpend = (existing?.spendByBucket ?? {}) as Record<string, unknown>
  const nextSpend = (next.spendByBucket ?? {}) as Record<string, unknown>
  for (const [id, grant] of Object.entries(nextSpend)) {
    if (grant != null && !same(grant, prevSpend[id])) return 'sets a spend limit'
  }
  // The open plan's grant: switching plans moves an existing grant here, which is fine.
  const known = [existing?.spendPermission, ...Object.values(prevSpend)]
  if (next.spendPermission != null && !known.some((g) => same(next.spendPermission, g))) {
    return 'sets a spend limit'
  }
  return null
}
