// F10: the validity score (System Map, Detail A). Six calculators, each 0 to 1 with
// a weight and a reason, summed to 0..100; then two hard rules can lower the total.
// Weights are the System Map's starting values, to tune once the backtest runs.
import type { CheckClusterResult, ValidityFactor, ValidityFactorKey } from '@broke-agent/contracts';
import { INJECTION_QUALITY_CAP } from '@broke-agent/inference';

export const WEIGHTS: Record<ValidityFactorKey, number> = {
  source_reputation: 0.3,
  corroboration: 0.25,
  primary_source: 0.2,
  market_confirmation: 0.1,
  content_quality: 0.1,
  freshness: 0.05,
};

/** Hard rule 1: a cluster with only social posts stays below every gate (65), so it is shown but never acts. */
export const SOCIAL_ONLY_CAP = 60;
/** Hard rule 2: a cluster a primary source has contradicted is capped far below the gates. */
export const CONTRADICTED_CAP = 30;
/** Corroboration by distinct established origins: 0, 1, 2, 3, 4, 5+. */
export const CORROBORATION_SCORES = [0, 0.2, 0.5, 0.75, 0.9, 1] as const;
/** Freshness decays from 1 at first sight to about 0.05 at 48 hours. */
export const FRESHNESS_DECAY_HOURS = 16;

export interface Member {
  itemId: string; sourceId: string; sourceName: string;
  kind: 'filing' | 'press' | 'outlet' | 'social';
  tier: number; reputation: number; established: boolean;
  originGroupId: string; publishedAt: string;
  contentQuality: number | null; injectionFlag: boolean;
}

export interface Evidence {
  members: Member[];
  firstSeen: string;
  check: CheckClusterResult;
  asOf: Date;
  /** Set when a primary source has settled against this claim. */
  contradictedBy?: string;
}

const round = (x: number, dp = 3) => Math.round(x * 10 ** dp) / 10 ** dp;
const factor = (key: ValidityFactorKey, score: number, reason: string): ValidityFactor =>
  ({ key, score: round(Math.max(0, Math.min(1, score))), weight: WEIGHTS[key], reason });

/** Each origin counts once, as its first publisher; the best origin sets the score. */
export function sourceReputation(e: Evidence): ValidityFactor {
  const firsts = originFirsts(e.members);
  const best = firsts.sort((a, b) => b.reputation - a.reputation)[0];
  if (!best) return factor('source_reputation', 0, 'no sources');
  return factor('source_reputation', best.reputation, `best origin: ${best.sourceName} (tier ${best.tier})`);
}

export function corroboration(e: Evidence): ValidityFactor {
  const firsts = originFirsts(e.members);
  const counted = firsts.filter((m) => m.established);
  const n = counted.length;
  const newOnes = firsts.length - n;
  const reason = `${n} independent origin${n === 1 ? '' : 's'}`
    + (newOnes ? `; ${newOnes} from sources first seen under 30 days ago not counted` : '')
    + (e.members.length > firsts.length ? `; ${e.members.length - firsts.length} copies of the same origin counted once` : '');
  return factor('corroboration', CORROBORATION_SCORES[Math.min(n, 5)], reason);
}

export function primarySource(e: Evidence): ValidityFactor {
  const own = e.members.find((m) => m.kind === 'filing' || m.kind === 'press');
  if (own) return factor('primary_source', 1, own.kind === 'filing' ? 'an SEC filing is in the cluster' : `company press release via ${own.sourceName}`);
  const why = e.check.reasons?.[0] ?? (e.check.primaryMatch >= 1 ? 'primary source found' : 'no primary source found');
  return factor('primary_source', e.check.primaryMatch, e.check.primaryUrl ? `${why} (${e.check.primaryUrl})` : why);
}

export function marketConfirmation(e: Evidence): ValidityFactor {
  const why = e.check.reasons?.find((r) => /price|market|traded|move/i.test(r)) ?? 'from the research check';
  return factor('market_confirmation', e.check.marketConfirmation, why);
}

export function contentQuality(e: Evidence): ValidityFactor {
  const scored = e.members.filter((m) => m.contentQuality !== null);
  if (!scored.length) return factor('content_quality', 0.5, 'not scored; neutral');
  const values = scored.map((m) => (m.injectionFlag ? Math.min(m.contentQuality!, INJECTION_QUALITY_CAP) : m.contentQuality!));
  const best = Math.max(...values);
  const flagged = scored.filter((m) => m.injectionFlag).length;
  return factor('content_quality', best, `best of ${scored.length} item${scored.length === 1 ? '' : 's'}`
    + (flagged ? `; ${flagged} flagged for instruction-like text and capped` : ''));
}

export function freshness(e: Evidence): ValidityFactor {
  const hours = Math.max(0, (e.asOf.getTime() - Date.parse(e.firstSeen)) / 3600_000);
  return factor('freshness', Math.exp(-hours / FRESHNESS_DECAY_HOURS), `first seen ${hours < 1 ? 'under 1 hour' : `${hours.toFixed(0)} hours`} ago`);
}

export const CALCULATORS = [sourceReputation, corroboration, primarySource, marketConfirmation, contentQuality, freshness];

export interface ValidityResult { validity: number; factors: ValidityFactor[]; rules: string[] }

export function validityScore(factors: ValidityFactor[], e?: Pick<Evidence, 'members' | 'contradictedBy'>): ValidityResult {
  const total = factors.reduce((sum, f) => sum + f.score * f.weight, 0);
  let validity = Math.round(Math.max(0, Math.min(1, total)) * 100);
  const rules: string[] = [];
  if (e && e.members.length && e.members.every((m) => m.kind === 'social') && validity > SOCIAL_ONLY_CAP) {
    validity = SOCIAL_ONLY_CAP;
    rules.push(`social posts only: capped at ${SOCIAL_ONLY_CAP}`);
  }
  if (e?.contradictedBy && validity > CONTRADICTED_CAP) {
    validity = CONTRADICTED_CAP;
    rules.push(`contradicted by a primary source (${e.contradictedBy}): capped at ${CONTRADICTED_CAP}`);
  }
  return { validity, factors, rules };
}

export function scoreCluster(e: Evidence): ValidityResult {
  return validityScore(CALCULATORS.map((calc) => calc(e)), e);
}

/** One member per origin group: its first publisher. */
function originFirsts(members: Member[]): Member[] {
  const byOrigin = new Map<string, Member>();
  for (const m of [...members].sort((a, b) => a.publishedAt.localeCompare(b.publishedAt))) {
    if (!byOrigin.has(m.originGroupId)) byOrigin.set(m.originGroupId, m);
  }
  return [...byOrigin.values()];
}
