// F3: canonical URL, main-text extraction, text folding and the exact-dedupe hash.
// All of it runs in code, never in the model, and is deterministic.
import { createHash } from 'node:crypto';
import { Readability } from '@mozilla/readability';
import { parseHTML } from 'linkedom';

const TRACKING = /^(utm_|fbclid$|gclid$|dclid$|msclkid$|mc_|ref$|ref_src$|cmpid$|cmp$|src$|ncid$|guccounter$|soc_src$|soc_trk$|taid$|smid$|sr_share$|mod$|yptr$|__twitter_impression$|igshid$|si$)/i;

/** Tracking parameters removed, host lowercased without www., query keys sorted, fragment and trailing slash dropped. */
export function canonicalUrl(raw: string): string {
  const u = new URL(raw);
  u.hash = '';
  u.hostname = u.hostname.toLowerCase().replace(/^www\./, '');
  if ((u.protocol === 'http:' && u.port === '80') || (u.protocol === 'https:' && u.port === '443')) u.port = '';
  for (const key of [...u.searchParams.keys()]) if (TRACKING.test(key)) u.searchParams.delete(key);
  u.searchParams.sort();
  return u.toString().replace(/\/$/, '').replace(/\?$/, '');
}

/** The registrable-ish host of a URL, for source lookup: 'www.reuters.com' -> 'reuters.com'. */
export function hostOf(url: string): string {
  try { return new URL(url).hostname.toLowerCase().replace(/^www\./, ''); } catch { return ''; }
}

/**
 * NFKC, typography folding, zero-width characters removed, whitespace collapsed.
 * Case is kept: the model reads this text, and "Apple" is not "apple".
 */
export function foldText(text: string): string {
  return text
    .normalize('NFKC')
    .replace(/[​-‍⁠﻿­]/g, '')
    .replace(/[   ]/g, ' ')
    .replace(/[‘’‚‛′]/g, "'")
    .replace(/[“”„‟″]/g, '"')
    .replace(/[‐‑‒–—―−]/g, '-')
    .replace(/…/g, '...')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** SHA-256 of the folded, lowercased text: two copies of one story hash the same. */
export function contentHash(text: string): string {
  return createHash('sha256').update(foldText(text).toLowerCase().replace(/\s+/g, ' ')).digest('hex');
}

export interface ExtractedPage { text: string; title: string; canonicalUrl?: string }

/** Main text of an HTML page via Readability, falling back to all visible text. Prefers rel=canonical. */
export function extractMainText(html: string, url: string): ExtractedPage {
  const { document } = parseHTML(html);
  const relCanonical = document.querySelector('link[rel="canonical"]')?.getAttribute('href') ?? undefined;
  let canonical: string | undefined;
  if (relCanonical) {
    try { canonical = canonicalUrl(new URL(relCanonical, url).toString()); } catch { canonical = undefined; }
  }
  const title = document.querySelector('title')?.textContent?.trim() ?? '';
  let text = '';
  try {
    const article = new Readability(document as unknown as ConstructorParameters<typeof Readability>[0], { charThreshold: 200 }).parse();
    text = article?.textContent ?? '';
  } catch { text = ''; }
  if (text.trim().length < 200) text = stripTags(html);
  return { text: foldText(text), title, canonicalUrl: canonical };
}

/** Crude tag stripper for filings and pages Readability cannot parse. */
export function stripTags(html: string): string {
  return foldText(html
    .replace(/<(script|style|noscript|head)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>|<\/(p|div|tr|li|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;|&#34;/gi, '"')
    .replace(/&#39;|&apos;|&rsquo;|&#8217;/gi, "'")
    .replace(/&ldquo;|&rdquo;|&#8220;|&#8221;/gi, '"')
    .replace(/&mdash;|&#8212;|&ndash;|&#8211;/gi, '-')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))));
}
