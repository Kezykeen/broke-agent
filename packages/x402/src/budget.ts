import type { Budget, MicroUsdc } from '@broke-agent/contracts'

export type BudgetSnapshot = {
  kind: 'data'
  total: MicroUsdc
  spent: MicroUsdc
  remaining: MicroUsdc
}

/**
 * I9 — PeeKay owns the data budget. LLM budget stays with Alex.
 * Pure in-memory tracker; the app can persist snapshots.
 */
export class BudgetTracker implements Budget {
  #total: MicroUsdc
  #spent: MicroUsdc

  constructor(total: MicroUsdc, spent: MicroUsdc = 0n) {
    if (spent > total) throw new Error('spent cannot exceed total')
    this.#total = total
    this.#spent = spent
  }

  async remaining(kind: 'data'): Promise<MicroUsdc> {
    if (kind !== 'data') throw new Error(`unknown budget kind: ${kind}`)
    return this.#total - this.#spent
  }

  snapshot(): BudgetSnapshot {
    return {
      kind: 'data',
      total: this.#total,
      spent: this.#spent,
      remaining: this.#total - this.#spent,
    }
  }

  /** Reserve spend; throws if over remaining. */
  charge(amount: MicroUsdc): void {
    if (amount < 0n) throw new Error('amount must be >= 0')
    if (this.#spent + amount > this.#total) {
      throw new Error('data budget exceeded')
    }
    this.#spent += amount
  }

  topUp(amount: MicroUsdc): void {
    if (amount < 0n) throw new Error('amount must be >= 0')
    this.#total += amount
  }

  setTotal(total: MicroUsdc): void {
    if (total < this.#spent) throw new Error('total cannot be below spent')
    this.#total = total
  }
}
