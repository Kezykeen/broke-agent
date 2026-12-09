// Which vendor a call starts at, learned from timeouts. Ported from lanesra-inference routing.py.
// Each vendor carries a penalty in [0, 1]: an exponential moving average of "did this ask time out",
// halved every `halfLifeMs` without news. Per process and in memory.

const ALPHA = 0.2;      // weight of one observation: five timeouts in a row reach 0.67
const MAX_SKIP = 0.95;  // keep a trickle of calls on even a fully penalised vendor

export class VendorHealth {
  private state = new Map<string, { penalty: number; at: number }>();
  private readonly slowMs: number;
  private readonly halfLifeMs: number;
  private readonly clock: () => number;
  private readonly rng: () => number;

  constructor(slowMs = 20_000, halfLifeMs = 300_000, clock: () => number = Date.now, rng: () => number = Math.random) {
    this.slowMs = slowMs;
    this.halfLifeMs = halfLifeMs;
    this.clock = clock;
    this.rng = rng;
  }

  penalty(vendorId: string): number {
    const s = this.state.get(vendorId);
    if (!s || this.halfLifeMs <= 0) return 0;
    return s.penalty * 0.5 ** ((this.clock() - s.at) / this.halfLifeMs);
  }

  observe(vendorId: string, timedOut: boolean): void {
    if (this.halfLifeMs <= 0) return;
    const before = this.penalty(vendorId);
    this.state.set(vendorId, { penalty: before + ALPHA * (Number(timedOut) - before), at: this.clock() });
  }

  /** Preferred order, with the first vendor not passed over moved to the head. */
  order(vendorIds: string[]): string[] {
    if (vendorIds.length < 2) return vendorIds;
    for (const id of vendorIds) {
      if (this.rng() >= Math.min(this.penalty(id), MAX_SKIP)) return [id, ...vendorIds.filter((v) => v !== id)];
    }
    return vendorIds;
  }

  /** What a vendor with a fallback behind it may spend: less the more it hangs. */
  tryMs(vendorId: string, vendorTryMs: number): number {
    return Math.min(vendorTryMs, Math.max(this.slowMs, vendorTryMs * (1 - this.penalty(vendorId))));
  }

  /** Count an ask as a timeout the moment it is overdue, without cancelling it. */
  watch(vendorId: string): { answered(): void; timedOut(): void; done(): void } {
    let reported = false;
    const timedOut = () => {
      if (!reported) { reported = true; this.observe(vendorId, true); }
    };
    const timer = setTimeout(timedOut, this.slowMs);
    return { answered: () => this.observe(vendorId, false), timedOut, done: () => clearTimeout(timer) };
  }
}
