// F12: trusted source, 3+ origins in an hour, or a PriceMove (I3). At most 5 event runs per stock per day.
import type { PriceMove, TriggerEvent } from '@broke-agent/contracts';

export const MAX_EVENT_RUNS_PER_STOCK_PER_DAY = 5;

export function fromPriceMove(move: PriceMove): TriggerEvent | null {
  if (Math.abs(move.pctMove) <= 2) return null;
  return { companyId: move.companyId, reason: 'price_move', itemIds: [], at: move.at };
}
