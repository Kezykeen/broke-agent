import type { Collector } from './types.ts';

// Needs SEC_USER_AGENT in the environment.
export const secEdgar: Collector = {
  id: 'secEdgar',
  intervalMinutes: 10,
  async collect(cursor) {
    // TODO: poll the source from `cursor`, map results to RawItem fields, return the new cursor.
    return { items: [], cursor };
  },
};
