import { describe, expect, it } from 'vitest'
import type { Bucket } from '@broke-agent/contracts'
import { bookPlanFor, mergeBucketFromBook } from '../src/executionWorkers.ts'

const plan = (id: string, over: Partial<Bucket> = {}): Bucket =>
  ({
    id,
    status: 'active',
    automation: 'copilot',
    usdcTotal: 0n,
    allocations: [],
    permission: { usdcCap: 0n, expires: '' },
    ...over,
  }) as unknown as Bucket

describe('wallet state reads the right plan from the book', () => {
  const funded = plan('p2', {
    automation: 'autopilot',
    usdcTotal: 5_000_000n,
    permission: { usdcCap: 5_000_000n, expires: '2099-01-01T00:00:00Z' } as Bucket['permission'],
  })
  // The plan open in the app (book.bucket) is p1, which has no spend limit.
  const book = { bucket: plan('p1'), buckets: [plan('p1'), funded] }

  it("uses the plan's own entry in buckets[], not the plan open in the app", () => {
    expect(bookPlanFor(book, 'p2')).toBe(funded)
    expect(bookPlanFor(book, 'p1')?.id).toBe('p1')
    expect(bookPlanFor(book, 'nope')).toBeNull()
    expect(bookPlanFor({ bucket: plan('p1') }, 'p2')).toBeNull()
  })

  it("never copies another plan's limit, status or automation", () => {
    const relational = plan('p2', { status: 'paused' })
    expect(mergeBucketFromBook(relational, plan('p1'))).toBe(relational)
    const merged = mergeBucketFromBook(relational, funded)
    expect(merged.permission.usdcCap).toBe(5_000_000n)
    expect(merged.status).toBe('active')
    expect(merged.automation).toBe('autopilot')
  })
})
