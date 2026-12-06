// F4: items naming no tracked company stop here, before any paid model call.
import type { Company } from '@broke-agent/contracts';
import { buildMatcher, type MatcherOptions } from './mentions.ts';

/** Company ids named in a text, in order of first mention. */
export function buildTickerFilter(companies: Company[], opts: MatcherOptions = {}) {
  const match = buildMatcher(companies, opts);
  return (text: string): string[] => match(text).map((m) => m.companyId);
}
