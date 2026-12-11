import type { Bucket } from '@broke-agent/contracts'
import type { StoredSpendPermission } from '../lib/chain/spendPermission'
import type { BookState } from '../providers/bookTypes'

/** Normalize legacy single-bucket books into multi-plan shape. */
export function normalizeBookPlans(input: {
  userId: string
  bucket?: Bucket | null
  buckets?: Bucket[] | null
  activeBucketId?: string | null
  spendPermission?: StoredSpendPermission | null
  spendByBucket?: Record<string, StoredSpendPermission | null> | null
  capSpendOffset?: bigint | null
  capSpendOffsetByBucket?: Record<string, bigint> | null
}): Pick<
  BookState,
  | 'buckets'
  | 'activeBucketId'
  | 'bucket'
  | 'spendByBucket'
  | 'spendPermission'
  | 'capSpendOffsetByBucket'
  | 'capSpendOffset'
> {
  const fromList = Array.isArray(input.buckets)
    ? input.buckets.filter((b) => b && typeof b.id === 'string')
    : []
  const legacy = input.bucket && typeof input.bucket.id === 'string' ? input.bucket : null
  const buckets = fromList.length > 0 ? fromList : legacy ? [legacy] : []
  if (buckets.length === 0 || !buckets[0]) {
    // Caller must supply a fallback bucket — empty shape for corrupt payloads.
    const empty = legacy ?? ({ id: '', userId: input.userId } as Bucket)
    return {
      buckets: legacy ? [legacy] : [],
      activeBucketId: empty.id,
      bucket: empty,
      spendByBucket: {},
      spendPermission: input.spendPermission ?? null,
      capSpendOffsetByBucket: {},
      capSpendOffset: input.capSpendOffset ?? 0n,
    }
  }

  // Prefer explicit active id, else legacy bucket id, else first open plan.
  const preferred =
    input.activeBucketId ??
    legacy?.id ??
    buckets.find((b) => b.status !== 'closed')?.id ??
    buckets[0]!.id

  const active =
    buckets.find((b) => b.id === preferred) ??
    buckets.find((b) => b.status !== 'closed') ??
    buckets[0]!

  const activeBucketId = active.id

  const spendByBucket: Record<string, StoredSpendPermission | null> = {
    ...(input.spendByBucket ?? {}),
  }
  if (input.spendPermission && spendByBucket[activeBucketId] == null) {
    spendByBucket[activeBucketId] = input.spendPermission
  }

  const capSpendOffsetByBucket: Record<string, bigint> = {
    ...(input.capSpendOffsetByBucket ?? {}),
  }
  if (input.capSpendOffset != null && capSpendOffsetByBucket[activeBucketId] == null) {
    capSpendOffsetByBucket[activeBucketId] = input.capSpendOffset
  }

  // Ensure every plan has a spend/offset slot.
  for (const b of buckets) {
    if (!(b.id in spendByBucket)) spendByBucket[b.id] = null
    if (!(b.id in capSpendOffsetByBucket)) capSpendOffsetByBucket[b.id] = 0n
  }

  return {
    buckets,
    activeBucketId,
    bucket: active,
    spendByBucket,
    spendPermission: spendByBucket[activeBucketId] ?? null,
    capSpendOffsetByBucket,
    capSpendOffset: capSpendOffsetByBucket[activeBucketId] ?? 0n,
  }
}

/** Write the active plan back into `buckets` and keep singular mirrors in sync. */
export function withActiveBucket(
  state: BookState,
  nextBucket: Bucket,
  extras?: {
    spendPermission?: StoredSpendPermission | null
    capSpendOffset?: bigint
  },
): BookState {
  const buckets = state.buckets.some((b) => b.id === nextBucket.id)
    ? state.buckets.map((b) => (b.id === nextBucket.id ? nextBucket : b))
    : [...state.buckets, nextBucket]

  const spendByBucket = { ...state.spendByBucket }
  const capSpendOffsetByBucket = { ...state.capSpendOffsetByBucket }

  if (extras && 'spendPermission' in extras) {
    spendByBucket[nextBucket.id] = extras.spendPermission ?? null
  }
  if (extras && 'capSpendOffset' in extras && extras.capSpendOffset != null) {
    capSpendOffsetByBucket[nextBucket.id] = extras.capSpendOffset
  }

  return {
    ...state,
    buckets,
    activeBucketId: nextBucket.id,
    bucket: nextBucket,
    spendByBucket,
    spendPermission: spendByBucket[nextBucket.id] ?? null,
    capSpendOffsetByBucket,
    capSpendOffset: capSpendOffsetByBucket[nextBucket.id] ?? 0n,
  }
}

export function selectActiveBucket(state: BookState, bucketId: string): BookState {
  const next = state.buckets.find((b) => b.id === bucketId)
  if (!next) return state
  return {
    ...state,
    activeBucketId: next.id,
    bucket: next,
    spendPermission: state.spendByBucket[next.id] ?? null,
    capSpendOffset: state.capSpendOffsetByBucket[next.id] ?? 0n,
  }
}

export function openPlans(buckets: readonly Bucket[]): Bucket[] {
  return buckets.filter((b) => b.status !== 'closed')
}

export function closedPlans(buckets: readonly Bucket[]): Bucket[] {
  return buckets.filter((b) => b.status === 'closed')
}

/** Mark a plan closed in the list without selecting it. */
export function withClosedBucket(state: BookState, bucketId: string): BookState {
  const closed = state.buckets.find((b) => b.id === bucketId)
  if (!closed || closed.status === 'closed') return state

  const nextClosed: Bucket = { ...closed, status: 'closed' }
  const buckets = state.buckets.map((b) =>
    b.id === bucketId ? nextClosed : b,
  )
  const spendByBucket = { ...state.spendByBucket, [bucketId]: null }
  const remaining = openPlans(buckets)
  // Keep current selection when ending a sibling; otherwise fall back to another open plan.
  const fallback =
    remaining.find((b) => b.id === state.activeBucketId) ??
    remaining[0] ??
    nextClosed

  return {
    ...state,
    buckets,
    spendByBucket,
    activeBucketId: fallback.id,
    bucket: fallback,
    spendPermission: spendByBucket[fallback.id] ?? null,
    capSpendOffset: state.capSpendOffsetByBucket[fallback.id] ?? 0n,
  }
}
