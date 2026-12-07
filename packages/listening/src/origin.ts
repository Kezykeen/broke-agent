// F8 (P1): MinHash over 5-word shingles, 128 hashes, 16 bands of 8; Jaccard >= 0.8 shares an origin_group_id.
export const MINHASH = { shingle: 5, hashes: 128, bands: 16, rows: 8, threshold: 0.8 } as const;

export function originGroupId(_text: string): string {
  throw new Error('origin fingerprint not implemented yet');
}
