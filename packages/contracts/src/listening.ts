// Contracts owned by Alex (listening and inference). Interfaces I2-I10.
import type { ClaimType, Gate } from './common.ts';

/** One item as stored by a collector, before any LLM call. */
export interface RawItem {
  id: string;
  sourceId: string;          // collector + source, e.g. 'finnhub', 'sec_8k', 'neynar'
  externalId: string;        // id at the source, for dedupe across runs
  url: string;
  canonicalUrl: string;
  publisher: string;
  title: string;
  text: string;              // main text after canonicalisation
  contentHash: string;       // SHA-256 of canonical text, exact dedupe
  originGroupId?: string;    // MinHash group (F8)
  companyIds: string[];      // from the ticker filter (F4)
  publishedAt: string;
  fetchedAt: string;
}

/** I6: published by Alex, read by Precious's decide() and PeeKay's decision log. */
export interface ClaimCluster {
  id: string; companyId: string; claim: string; claimType: ClaimType;
  direction: 1 | -1 | 0; confidence: number;                       // from inference
  sources: { publisher: string; url: string; tier: number; publishedAt: string; originGroupId: string }[];
  primaryMatch: number; marketConfirmation: number;                 // from Precious (I2)
  relevance: number;                                                // from Precious (I2)
  factors: ValidityFactor[];
  validity: number;                                                 // 0 to 100
  firstSeen: string; updatedAt: string; status: 'open' | 'published' | 'closed';
}

export type ValidityFactorKey =
  | 'source_reputation' | 'corroboration' | 'primary_source'
  | 'market_confirmation' | 'content_quality' | 'freshness';

export interface ValidityFactor { key: ValidityFactorKey; score: number; weight: number; reason: string }

/** I6: one per stock, run and gate level. */
export interface NewsScore {
  companyId: string; runId: string; gate: Gate;
  S: number; E: number; D: number; clusterIds: string[];
}

/** I4: emitted by Alex's trigger rules, turned into an event run by Precious's scheduler. */
export interface TriggerEvent {
  companyId: string; reason: 'trusted_source' | 'multi_origin' | 'price_move';
  itemIds: string[]; at: string;
}

/** I2: Precious's research check. Optional fields are proposed extras pending her sign-off. */
export interface CheckClusterRequest {
  companyId: string; claimType: ClaimType; firstSeen: string; claim: string;
  clusterId?: string; direction?: 1 | -1 | 0;
  asOf?: string;                      // no look-ahead past this time
}
export interface CheckClusterResult {
  primaryMatch: number;               // 0 to 1
  marketConfirmation: number;         // 0 to 1; 0.5 if the market has not traded
  relevance: number;                  // r, 0 to 1, from event sensitivity
  primaryUrl?: string;
  reasons?: string[];
}
export type CheckCluster = (req: CheckClusterRequest) => Promise<CheckClusterResult>;

/** I10: PeeKay's decision log reads these. */
export interface NewsReadApi {
  getCluster(id: string): Promise<ClaimCluster | null>;
  getNewsForStock(companyId: string, runId: string): Promise<{ score: NewsScore[]; clusters: ClaimCluster[] }>;
}
