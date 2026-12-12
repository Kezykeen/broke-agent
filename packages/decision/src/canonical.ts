// RFC 8785 (JCS) canonical JSON, plus sha256. Same value in, same bytes out,
// whatever order the keys were built in: that is what makes the intent key
// and the inputs hash reproducible.
//
// One extension to JCS: bigint is written as a decimal string ("11000000"),
// since JSON has no bigint and money in this system is bigint.
import { createHash } from 'node:crypto';

export function canonicalize(value: unknown): string {
  if (value === null) return 'null';
  switch (typeof value) {
    case 'boolean':
    case 'string':
      return JSON.stringify(value);
    case 'number':
      if (!Number.isFinite(value)) throw new Error(`canonicalize: ${value} is not valid JSON`);
      return JSON.stringify(value); // ECMAScript number formatting, as JCS requires
    case 'bigint':
      return JSON.stringify(value.toString());
    case 'object': {
      if (Array.isArray(value)) return `[${value.map((v) => canonicalize(v ?? null)).join(',')}]`;
      const obj = value as Record<string, unknown>;
      const keys = Object.keys(obj).filter((k) => obj[k] !== undefined).sort(); // UTF-16 code unit order
      return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalize(obj[k])}`).join(',')}}`;
    }
    default:
      throw new Error(`canonicalize: cannot encode ${typeof value}`);
  }
}

export function sha256Hex(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

/** The idempotency key from the PRD: one buy or sell per bucket, stock and day. */
/** One intent per plan, stock and decision time (asOf): re-running the same run is a no-op, a later run is a new intent. */
export function intentKey(parts: { bucketId: string; companyId: string; asOf: string; engineVersion: string }): string {
  return sha256Hex(canonicalize(parts));
}
