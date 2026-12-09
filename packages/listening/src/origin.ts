// F8: origin fingerprint. MinHash over 5-word shingles of the lowercased text,
// 128 hashes, LSH with 16 bands of 8 rows. Items whose estimated Jaccard
// similarity is 0.8 or more share an origin group, so one wire story on ten
// sites counts once for corroboration.
import { createHash } from 'node:crypto';

export const MINHASH = { shingle: 5, hashes: 128, bands: 16, rows: 8, threshold: 0.8 } as const;

const PRIME = 4294967311; // > 2^32
// Fixed seeds, so signatures are stable across processes and deploys.
const COEFFS: [number, number][] = Array.from({ length: MINHASH.hashes }, (_, i) => {
  const h = createHash('sha256').update(`minhash-seed-${i}`).digest();
  return [(h.readUInt32BE(0) % (PRIME - 1)) + 1, h.readUInt32BE(4) % PRIME];
});

function fnv1a(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** (a * x + b) mod p without losing precision: split a into 16-bit halves. */
function mulMod(a: number, x: number, b: number): number {
  const hi = Math.floor(a / 65536), lo = a % 65536;
  const t = ((hi * x) % PRIME) * 65536 % PRIME;
  return (t + lo * x + b) % PRIME;
}

export function shingles(text: string, k: number = MINHASH.shingle): Set<string> {
  const words = text.toLowerCase().normalize('NFKC').match(/[\p{L}\p{N}]+/gu) ?? [];
  const out = new Set<string>();
  if (words.length < k) { if (words.length) out.add(words.join(' ')); return out; }
  for (let i = 0; i + k <= words.length; i++) out.add(words.slice(i, i + k).join(' '));
  return out;
}

export function minhash(text: string): number[] {
  const sig = new Array<number>(MINHASH.hashes).fill(Number.MAX_SAFE_INTEGER);
  for (const s of shingles(text)) {
    const x = fnv1a(s);
    for (let i = 0; i < MINHASH.hashes; i++) {
      const v = mulMod(COEFFS[i][0], x, COEFFS[i][1]);
      if (v < sig[i]) sig[i] = v;
    }
  }
  return sig;
}

export function estimatedJaccard(a: number[], b: number[]): number {
  let same = 0;
  for (let i = 0; i < a.length; i++) if (a[i] === b[i]) same++;
  return same / a.length;
}

/** LSH band keys: two signatures that share any band are candidates. */
export function bandKeys(sig: number[]): string[] {
  const keys: string[] = [];
  for (let b = 0; b < MINHASH.bands; b++) keys.push(`${b}:${sig.slice(b * MINHASH.rows, (b + 1) * MINHASH.rows).join(',')}`);
  return keys;
}

/**
 * The origin group for a new item: the group of the most similar earlier item at or
 * above the threshold (found through LSH bands), else the item starts its own group.
 */
export function assignOrigin(
  item: { id: string; sig: number[] },
  earlier: { originGroupId: string; sig: number[] }[],
): string {
  const myBands = new Set(bandKeys(item.sig));
  let best: { id: string; j: number } | null = null;
  for (const e of earlier) {
    if (!bandKeys(e.sig).some((k) => myBands.has(k))) continue;
    const j = estimatedJaccard(item.sig, e.sig);
    if (j >= MINHASH.threshold && (!best || j > best.j)) best = { id: e.originGroupId, j };
  }
  return best?.id ?? `og_${item.id}`;
}
