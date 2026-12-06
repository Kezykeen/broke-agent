// Stand-ins until Precious's checkCluster (I2) and PeeKay's paidFetch (I8) land.
import type { CheckCluster, PaidFetch } from '@broke-agent/contracts';

export const fakeCheckCluster: CheckCluster = async () => ({
  primaryMatch: 0.5, marketConfirmation: 0.5, relevance: 0.5, reasons: ['fake research check'],
});

export const fakePaidFetch: PaidFetch = async (url) => ({ response: await fetch(url) });
