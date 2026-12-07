/** JSON helpers that preserve bigint (micro-USDC). */

export function stringifyBook(value: unknown): string {
  return JSON.stringify(value, (_k, v) =>
    typeof v === 'bigint' ? { __bigint: v.toString() } : v,
  )
}

export function parseBook<T>(raw: string): T {
  return JSON.parse(raw, (_k, v) => {
    if (v && typeof v === 'object' && '__bigint' in v && Object.keys(v).length === 1) {
      return BigInt((v as { __bigint: string }).__bigint)
    }
    return v
  }) as T
}
