// F11: S, E, D per stock and gate level, from the System Map's Detail B formula.
import type { ClaimCluster, Gate, NewsScore } from '@broke-agent/contracts';

export function newsScore(_companyId: string, _runId: string, _gate: Gate, _clusters: ClaimCluster[]): NewsScore {
  // TODO: implement Detail B; must match the System Map's worked example to two decimals.
  throw new Error('news score not implemented yet');
}
