import { describe, expect, it } from 'vitest';
import type { CheckClusterResult } from '@broke-agent/contracts';
import { canonicalUrl, contentHash, extractMainText, foldText } from '../src/canonical.ts';
import { addToCentroid, chooseCluster, cosineSimilarity } from '../src/cluster.ts';
import { prepareItems } from '../src/collect.ts';
import { clusterWeight, newsScore, recency } from '../src/newsScore.ts';
import { assignOrigin, estimatedJaccard, minhash } from '../src/origin.ts';
import { resolveSourceId } from '../src/sources.ts';
import { triggersFor } from '../src/triggers.ts';
import { shortName, type UniverseCompany } from '../src/universe.ts';
import { scoreCluster, validityScore, WEIGHTS, type Member } from '../src/validity.ts';

const asOf = new Date('2026-12-08T15:00:00Z');

describe('news score (System Map, Detail B worked example)', () => {
  // Nvidia, Balanced bucket, gate 75.
  const beat = { id: 'beat', direction: 1 as const, confidence: 0.9, relevance: 0.8, validity: 95, recency: 1 };
  const exportRumour = { id: 'export', direction: -1 as const, confidence: 0.7, relevance: 0.6, validity: 78, recency: 0.9 };
  const keynote = { id: 'keynote', direction: 0 as const, confidence: 0.8, relevance: 0.2, validity: 90, recency: 1 };
  const applePost = { id: 'apple', direction: 1 as const, confidence: 0.6, relevance: 0.5, validity: 31, recency: 1 };

  it('gives each cluster the worked example weight', () => {
    expect(clusterWeight(beat)).toBe(0.6);           // capped from 0.68
    expect(clusterWeight(exportRumour)).toBe(0.29);
    expect(clusterWeight(keynote)).toBe(0.14);
  });

  it('morning: S, E and D match the decision engine fixture', () => {
    const ns = newsScore('nvda', 'run_morning', 75, [beat, exportRumour, keynote, applePost]);
    expect(ns.clusterIds).toEqual(['beat', 'export', 'keynote']);  // the anonymous post is below the gate
    expect(ns.E).toBeCloseTo(1.03, 10);
    expect(ns.S).toBeCloseTo((0.6 - 0.29) / 1.03, 10);
    expect(ns.D).toBeCloseTo(1 - 0.31 / 0.89, 10);
    expect(ns.D.toFixed(2)).toBe('0.65');                          // over 0.6: the engine holds
  });

  it('afternoon: the denied export story drops below the gate', () => {
    const ns = newsScore('nvda', 'run_afternoon', 75, [beat, { ...exportRumour, validity: 30 }, keynote]);
    expect(ns.E).toBeCloseTo(0.74, 10);
    expect(ns.S).toBeCloseTo(0.6 / 0.74, 10);
    expect(ns.D).toBe(0);
  });

  it('no clusters means no evidence', () => {
    expect(newsScore('nvda', 'r', 65, [])).toMatchObject({ S: 0, E: 0, D: 0, clusterIds: [] });
  });

  it('recency halves every 24 hours', () => {
    expect(recency('2026-12-08T15:00:00Z', asOf)).toBe(1);
    expect(recency('2026-12-07T15:00:00Z', asOf)).toBeCloseTo(0.5, 10);
  });
});

describe('validity (System Map, Detail A worked example)', () => {
  const member = (over: Partial<Member>): Member => ({
    itemId: 'i', sourceId: 'reuters.com', sourceName: 'Reuters', kind: 'outlet', tier: 1, reputation: 0.9, established: true,
    originGroupId: 'og1', publishedAt: '2026-12-08T11:24:00Z', contentQuality: 0.9, injectionFlag: false, ...over,
  });
  const check: CheckClusterResult = { primaryMatch: 1, marketConfirmation: 0.7, relevance: 0.8, primaryUrl: 'https://sec.gov/x', reasons: ['SEC 8-K 2.02 filed 2026-12-08'] };

  it('the earnings-beat cluster scores 95', () => {
    const members = [
      member({ itemId: 'f', sourceId: 'sec.gov', sourceName: 'SEC EDGAR', kind: 'filing', tier: 0, reputation: 1, originGroupId: 'og0' }),
      ...['og1', 'og2', 'og3', 'og4'].map((og, i) => member({ itemId: `n${i}`, originGroupId: og })),
    ];
    const res = scoreCluster({ members, firstSeen: '2026-12-08T11:24:00Z', check, asOf });
    const by = Object.fromEntries(res.factors.map((f) => [f.key, f.score]));
    expect(by.source_reputation).toBe(1);
    expect(by.corroboration).toBe(1);        // 5 origins
    expect(by.primary_source).toBe(1);
    expect(by.market_confirmation).toBe(0.7);
    expect(by.content_quality).toBe(0.9);
    expect(by.freshness).toBeCloseTo(0.8, 1);
    expect(res.validity).toBe(95);
    expect(res.factors.every((f) => f.reason.length > 0)).toBe(true);
  });

  it('weights add up to 1', () => {
    expect(Object.values(WEIGHTS).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
  });

  it('ten copies of one wire story count once for corroboration', () => {
    const members = Array.from({ length: 10 }, (_, i) => member({ itemId: `c${i}`, originGroupId: 'og_ap', sourceName: `site${i}` }));
    const res = scoreCluster({ members, firstSeen: '2026-12-08T14:00:00Z', check: { ...check, primaryMatch: 0 }, asOf });
    expect(res.factors.find((f) => f.key === 'corroboration')!.score).toBe(0.2);
  });

  it('new sources do not corroborate', () => {
    const members = [member({ originGroupId: 'a', established: false }), member({ originGroupId: 'b', established: false })];
    const f = scoreCluster({ members, firstSeen: '2026-12-08T14:00:00Z', check, asOf }).factors.find((x) => x.key === 'corroboration')!;
    expect(f.score).toBe(0);
    expect(f.reason).toMatch(/first seen under 30 days/);
  });

  it('hard rule: social posts alone stay below every gate', () => {
    const members = Array.from({ length: 6 }, (_, i) => member({ kind: 'social', reputation: 1, tier: 0, originGroupId: `s${i}` }));
    const res = scoreCluster({ members, firstSeen: '2026-12-08T14:30:00Z', check, asOf });
    expect(res.validity).toBe(60);
    expect(res.rules[0]).toMatch(/social/);
  });

  it('hard rule: a primary-source contradiction caps validity', () => {
    const res = validityScore(Object.keys(WEIGHTS).map((key) => ({ key: key as keyof typeof WEIGHTS, score: 1, weight: WEIGHTS[key as keyof typeof WEIGHTS], reason: 'x' })), { members: [member({})], contradictedBy: 'press release' });
    expect(res.validity).toBe(30);
  });

  it('an injection-flagged item has its content quality capped', () => {
    const res = scoreCluster({ members: [member({ contentQuality: 0.95, injectionFlag: true })], firstSeen: '2026-12-08T14:00:00Z', check, asOf });
    expect(res.factors.find((f) => f.key === 'content_quality')!.score).toBe(0.2);
  });
});

describe('clustering', () => {
  const v = (x: number[]) => x;
  const open = [{ clusterId: 'a', claimType: 'earnings', direction: 1, centroid: v([1, 0, 0]), n: 2, firstSeen: '2026-12-08T10:00:00Z', lastItemAt: '2026-12-08T11:00:00Z' }];

  it('joins the nearest compatible cluster above the threshold', () => {
    expect(chooseCluster({ claimType: 'earnings', direction: 1, embedding: [0.99, 0.1, 0], publishedAt: '2026-12-08T12:00:00Z' }, open, 0.85)?.clusterId).toBe('a');
    expect(chooseCluster({ claimType: 'other', direction: 1, embedding: [0.99, 0.1, 0], publishedAt: '2026-12-08T12:00:00Z' }, open, 0.85)?.clusterId).toBe('a');
  });

  it('keeps opposite claims, other types, distant claims and old clusters apart', () => {
    const base = { claimType: 'earnings' as const, direction: 1 as const, embedding: [1, 0, 0], publishedAt: '2026-12-08T12:00:00Z' };
    expect(chooseCluster({ ...base, direction: -1 }, open, 0.85)).toBeNull();
    expect(chooseCluster({ ...base, claimType: 'deal' }, open, 0.85)).toBeNull();
    expect(chooseCluster({ ...base, embedding: [0, 1, 0] }, open, 0.85)).toBeNull();
    expect(chooseCluster({ ...base, publishedAt: '2026-12-10T11:00:00Z' }, open, 0.85)).toBeNull(); // 49 h after the first item
  });

  it('updates the centroid as a running mean', () => {
    expect(addToCentroid([1, 0], 1, [0, 1])).toEqual([0.5, 0.5]);
    expect(cosineSimilarity([1, 0], [1, 0])).toBe(1);
  });
});

describe('origin fingerprint (MinHash)', () => {
  const story = 'Nvidia said on Wednesday that quarterly revenue rose to 35.1 billion dollars, beating analyst estimates, as demand for its data center chips stayed strong across cloud providers and large enterprises. '
    + 'The company forecast fourth quarter revenue of about 37.5 billion dollars, plus or minus two percent, above the average estimate of analysts polled by data providers. '
    + 'Shares rose about three percent in extended trading after the results were released, adding to a gain of more than two hundred percent over the past twelve months. '
    + 'Chief executive Jensen Huang said demand for the new Blackwell chips was incredible and that production was ramping up across several suppliers.';

  it('a syndicated copy with a different tagline joins the same origin', () => {
    const a = minhash(story);
    const b = minhash(`${story} (Reporting by staff; editing by desk)`);
    expect(estimatedJaccard(a, b)).toBeGreaterThanOrEqual(0.8);
    expect(assignOrigin({ id: 'b', sig: b }, [{ originGroupId: 'og_a', sig: a }])).toBe('og_a');
  });

  it('a different story starts its own origin', () => {
    const other = minhash('Apple named a new chief operating officer on Monday after a long search, the company said in a statement to employees');
    expect(assignOrigin({ id: 'x', sig: other }, [{ originGroupId: 'og_a', sig: minhash(story) }])).toBe('og_x');
  });
});

describe('canonicalisation and dedupe', () => {
  it('two tracking links to one story give one URL', () => {
    expect(canonicalUrl('https://www.Reuters.com/tech/nvidia-beats/?utm_source=x&utm_medium=y#top'))
      .toBe(canonicalUrl('https://reuters.com/tech/nvidia-beats?fbclid=abc'));
  });

  it('typography and spacing do not change the hash', () => {
    expect(contentHash('Nvidia’s “record” quarter — up 94%')).toBe(contentHash("Nvidia's  \"record\" quarter - up 94%"));
    expect(foldText('ＮＶＤＡ up​ 5%')).toBe('NVDA up 5%');
  });

  it('extracts article text and prefers rel=canonical', () => {
    const body = '<p>' + 'Nvidia reported record revenue for the third quarter, driven by data center sales. '.repeat(8) + '</p>';
    const html = `<html><head><title>T</title><link rel="canonical" href="https://www.example.com/a?utm_source=z"></head><body><nav>Menu Home About</nav><article>${body}</article><footer>Cookie settings</footer></body></html>`;
    const page = extractMainText(html, 'https://example.com/a?x=1');
    expect(page.canonicalUrl).toBe('https://example.com/a');
    expect(page.text).toContain('Nvidia reported record revenue');
  });
});

describe('ticker filter on collected items', () => {
  const universe: UniverseCompany[] = [
    { id: 'nvda', ticker: 'NVDA', isin: '', name: 'NVIDIA Corporation', aliases: ['NVIDIA', 'Nvidia', 'NVDAx'], status: 'tradable', tokenAddress: '', cik: 1045810, tokenSymbols: ['NVDAx'] },
    { id: 'aapl', ticker: 'AAPL', isin: '', name: 'Apple Inc.', aliases: ['Apple'], status: 'tradable', tokenAddress: '', cik: 320193, tokenSymbols: [] },
    { id: 'now', ticker: 'NOW', isin: '', name: 'ServiceNow, Inc.', aliases: ['ServiceNow'], status: 'tradable', tokenAddress: '', cik: null, tokenSymbols: [] },
  ];
  const item = (title: string) => ({ externalId: title, url: `https://example.com/${encodeURIComponent(title)}`, publisher: 'X', title, text: '', publishedAt: '2026-12-08T10:00:00Z' });

  it('keeps items that name a tracked company and drops the rest', () => {
    const { rows, offTopic } = prepareItems('finnhub', [
      item('$NVDA rallies after results'), item('NVDAx volume spikes on Base'), item('Apple supplier warns'),
      item('apple pie recipes for the holidays'), item('Markets are open now'), item('ServiceNow beats'),
    ], universe, '2026-12-08T10:00:00Z');
    expect(rows.map((r) => r.companyIds)).toEqual([['nvda'], ['nvda'], ['aapl'], ['now']]);
    expect(offTopic).toBe(2);
  });

  it('short names drop company suffixes', () => {
    expect(shortName('NVIDIA Corporation')).toBe('NVIDIA');
    expect(shortName('Alphabet Inc. Class A')).toBe('Alphabet');
  });
});

describe('sources and triggers', () => {
  it('resolves sources by host, aggregator publisher name, filing and cast', () => {
    expect(resolveSourceId({ collector: 'finnhub', url: 'https://www.reuters.com/x', publisher: 'Reuters' })).toBe('reuters.com');
    expect(resolveSourceId({ collector: 'finnhub', url: 'https://finnhub.io/api/news?id=1', publisher: 'MarketWatch' })).toBe('marketwatch.com');
    expect(resolveSourceId({ collector: 'finnhub', url: 'https://finance.yahoo.com/news/x', publisher: 'Yahoo' })).toBe('finance.yahoo.com');
    expect(resolveSourceId({ collector: 'sec_8k', url: 'https://www.sec.gov/Archives/x', publisher: 'SEC EDGAR' })).toBe('sec.gov');
    expect(resolveSourceId({ collector: 'neynar', url: 'https://farcaster.xyz/dwr/0x1', publisher: '@DWR' })).toBe('farcaster:dwr');
  });

  const now = new Date('2026-12-08T15:00:00Z');
  const it8k = { id: 'f', sourceId: 'sec.gov', companyIds: ['nvda'], originGroupId: 'og_f', publishedAt: '2026-12-08T14:55:00Z' };
  const tiers = new Map([['sec.gov', { tier: 0 }], ['blog.example', { tier: 4 }]]);

  it('a trusted filing starts an event run', () => {
    expect(triggersFor([it8k], [it8k], tiers, now)).toEqual([{ companyId: 'nvda', reason: 'trusted_source', itemIds: ['f'], at: now.toISOString() }]);
  });

  it('three origins within an hour start an event run; two do not', () => {
    const blog = (i: number) => ({ id: `b${i}`, sourceId: 'blog.example', companyIds: ['aapl'], originGroupId: `og${i}`, publishedAt: '2026-12-08T14:30:00Z' });
    expect(triggersFor([blog(1)], [blog(1), blog(2)], tiers, now)).toEqual([]);
    expect(triggersFor([blog(3)], [blog(1), blog(2), blog(3)], tiers, now)[0]).toMatchObject({ companyId: 'aapl', reason: 'multi_origin' });
  });

  it('old items arriving late do not trigger', () => {
    expect(triggersFor([{ ...it8k, publishedAt: '2026-12-07T09:00:00Z' }], [], tiers, now)).toEqual([]);
  });
});
