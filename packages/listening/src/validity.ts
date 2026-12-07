// F10: six calculators, weights, two hard rules, a reason per factor. Weights are starting values.
import type { ValidityFactor, ValidityFactorKey } from '@broke-agent/contracts';

export const WEIGHTS: Record<ValidityFactorKey, number> = {
  source_reputation: 0.25,
  corroboration: 0.2,
  primary_source: 0.2,
  market_confirmation: 0.15,
  content_quality: 0.1,
  freshness: 0.1,
}; // TODO: confirm against the System Map

export function validityScore(factors: ValidityFactor[]): number {
  const total = factors.reduce((sum, f) => sum + f.score * f.weight, 0);
  // TODO: apply the two hard rules from the System Map before returning.
  return Math.round(Math.max(0, Math.min(1, total)) * 100);
}
