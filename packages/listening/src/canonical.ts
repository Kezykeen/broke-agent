// F3: canonical URL, text folding and exact-dedupe hash.
import { createHash } from 'node:crypto';

const TRACKING = /^(utm_|fbclid$|gclid$|mc_|ref$|cmpid$)/i;

export function canonicalUrl(raw: string): string {
  const u = new URL(raw);
  u.hash = '';
  u.hostname = u.hostname.toLowerCase().replace(/^www\./, '');
  for (const key of [...u.searchParams.keys()]) if (TRACKING.test(key)) u.searchParams.delete(key);
  u.searchParams.sort();
  return u.toString().replace(/\/$/, '');
}

export function foldText(text: string): string {
  return text
    .normalize('NFKC')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}

export function contentHash(text: string): string {
  return createHash('sha256').update(foldText(text).toLowerCase()).digest('hex');
}
