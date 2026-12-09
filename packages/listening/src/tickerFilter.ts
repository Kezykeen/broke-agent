// F4: items naming no tracked company stop here, before any paid model call.
import type { Company } from '@broke-agent/contracts';
import { buildMatcher, type MatcherOptions } from './mentions.ts';
import { matcherOptions, type UniverseCompany } from './universe.ts';

/** Company ids named in a text, in order of first mention. Everyday-word aliases follow the universe's rules by default. */
export function buildTickerFilter(companies: Company[], opts?: MatcherOptions) {
  const match = buildMatcher(companies, opts ?? matcherOptions(companies as UniverseCompany[]));
  return (text: string): string[] => match(text).map((m) => m.companyId);
}
