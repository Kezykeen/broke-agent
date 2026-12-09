// Company mention detection, ported from lanesra-inference mentions.py.
// Every alias of every company is matched in one pass, then reduced to non-overlapping spans, so one
// region of text counts once, for the company whose name covers most of it. Word boundaries are
// Unicode-aware. An alias that is also an everyday word ("Visa", "Target", ticker "NOW") counts only
// when capitalised, and one opening a sentence counts only if the text names the company another way too.
// Change from the original: `$TICKER` cashtags and `TICKERc` token symbols are added as aliases,
// because `$` counts as a word character and would otherwise block `NVDA` inside `$NVDA`.
import type { Company } from '@broke-agent/contracts';

export interface Mention { companyId: string; firstIndex: number; count: number }

/** `İ`, `I` and `ı` all read as `i`; each maps one character to one, so offsets stay the original's. */
function fold(text: string): string {
  return text.replace(/[İIı]/g, 'i').toLowerCase();
}

/** Scripts written without spaces: a Latin name sits flush against them and still counts. */
const UNSPACED: [number, number][] = [
  [0x3040, 0x30ff], [0x3400, 0x4dbf], [0x4e00, 0x9fff], [0xac00, 0xd7af], [0xf900, 0xfaff],
];

function isWordChar(ch: string): boolean {
  if (ch === '_' || ch === '$') return true;
  if (!/[\p{L}\p{N}]/u.test(ch)) return false;
  const p = ch.codePointAt(0)!;
  return !UNSPACED.some(([lo, hi]) => p >= lo && p <= hi);
}

const SENTENCE_START = /(?:^|[.!?]["'”’)]*\s|\n)[ \t]*(?:(?:[-+*•>#]|\d+[.)])[ \t]*)*["'“‘(\[_]*$/;

function opensSentence(text: string, start: number): boolean {
  return SENTENCE_START.test(text.slice(0, start));
}

interface Needle { companyId: string; text: string; guardLeft: boolean; guardRight: boolean; ambiguous: boolean; capitalOnly: boolean }

export interface MatcherOptions {
  /** Aliases (or tickers) that are also everyday words, per company id. */
  ambiguous?: Record<string, string[]>;
  /**
   * Aliases that count only when not written all in lowercase, but may open a sentence
   * (company names that are everyday words, such as Apple: headlines start with them).
   */
  capitalOnly?: Record<string, string[]>;
}

export function aliasesOf(c: Company): string[] {
  return [c.name, ...c.aliases, c.ticker, `$${c.ticker}`, `${c.ticker}c`];
}

function buildNeedles(companies: Company[], opts: MatcherOptions): Needle[] {
  const needles: Needle[] = [];
  const seen = new Set<string>();
  for (const c of companies) {
    const ambiguous = new Set((opts.ambiguous?.[c.id] ?? []).map((a) => fold(a.trim())));
    const capitalOnly = new Set((opts.capitalOnly?.[c.id] ?? []).map((a) => fold(a.trim())));
    for (const raw of aliasesOf(c)) {
      const text = fold(raw.trim());
      const key = `${c.id}\u0000${text}`;
      if (!text || seen.has(key)) continue;
      seen.add(key);
      needles.push({
        companyId: c.id, text,
        guardLeft: isWordChar(text[0]), guardRight: isWordChar(text[text.length - 1]),
        ambiguous: ambiguous.has(text), capitalOnly: capitalOnly.has(text),
      });
    }
  }
  return needles;
}

type Span = [start: number, end: number, companyId: string];

/** Collapse overlapping spans across companies, preferring the longest at each point. */
function mergeSpans(spans: Span[]): Span[] {
  const unique = [...new Map(spans.map((s) => [s.join('\u0000'), s])).values()];
  unique.sort((a, b) => a[0] - b[0] || (b[1] - b[0]) - (a[1] - a[0]) || (a[2] < b[2] ? -1 : a[2] > b[2] ? 1 : 0));
  const merged: Span[] = [];
  let cursor = -1;
  for (const s of unique) {
    const last = merged[merged.length - 1];
    if (last && s[0] === last[0] && s[1] === last[1]) { merged.push(s); continue; }
    if (s[0] < cursor) continue;
    merged.push(s);
    cursor = s[1];
  }
  return merged;
}

/** A detector for one company list, reusable across any number of texts. */
export function buildMatcher(companies: Company[], opts: MatcherOptions = {}): (text: string) => Mention[] {
  const needles = buildNeedles(companies, opts);
  return (text) => {
    if (!text || !needles.length) return [];
    const hay = fold(text);
    const sure = new Map<string, [number, number][]>();
    const unsure = new Map<string, [number, number][]>();
    for (const n of needles) {
      for (let start = hay.indexOf(n.text); start !== -1; start = hay.indexOf(n.text, start + 1)) {
        const end = start + n.text.length;
        if (n.guardLeft && start > 0 && isWordChar(hay[start - 1])) continue;
        if (n.guardRight && end < hay.length && isWordChar(hay[end])) continue;
        if (n.capitalOnly && !n.ambiguous) {
          const original = text.slice(start, end);
          if (original === original.toLowerCase()) continue;
        }
        if (n.ambiguous) {
          const original = text.slice(start, end);
          if (original === original.toLowerCase()) continue;
          if (opensSentence(text, start)) {
            unsure.set(n.companyId, [...(unsure.get(n.companyId) ?? []), [start, end]]);
            continue;
          }
        }
        sure.set(n.companyId, [...(sure.get(n.companyId) ?? []), [start, end]]);
      }
    }
    for (const [id, spans] of unsure) if (sure.has(id)) sure.get(id)!.push(...spans);
    const spans: Span[] = [...sure].flatMap(([id, held]) => held.map(([s, e]) => [s, e, id] as Span));
    const byCompany = new Map<string, number[]>();
    for (const [s, , id] of mergeSpans(spans)) byCompany.set(id, [...(byCompany.get(id) ?? []), s]);
    return [...byCompany]
      .map(([companyId, starts]) => ({ companyId, firstIndex: Math.min(...starts), count: starts.length }))
      .sort((a, b) => a.firstIndex - b.firstIndex);
  };
}
