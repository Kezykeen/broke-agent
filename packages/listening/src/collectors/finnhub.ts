import type { Collector } from './types.ts';

// Needs FINNHUB_API_KEY in the environment.
export const finnhub: Collector = {
  id: 'finnhub',
  intervalMinutes: 10,
  async collect(cursor) {
    // TODO: poll the source from `cursor`, map results to RawItem fields, return the new cursor.
    return { items: [], cursor };
  },
};
