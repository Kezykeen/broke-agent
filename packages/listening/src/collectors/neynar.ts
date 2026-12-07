import type { Collector } from './types.ts';

// Needs NEYNAR_API_KEY in the environment.
export const neynar: Collector = {
  id: 'neynar',
  intervalMinutes: 10,
  async collect(cursor) {
    // TODO: poll the source from `cursor`, map results to RawItem fields, return the new cursor.
    return { items: [], cursor };
  },
};
