/**
 * Browser-safe executor surface. On-chain settle / float / DB token resolve
 * live in `./onchain` so Vite client never pulls `@broke-agent/db` or Node crypto.
 */
export { canTransition, isTerminal, transitionIntent } from './intentMachine.ts'
export { createOrderIntent, type CreateIntentInput } from './createIntent.ts'
export { getWalletSnapshot, type SnapshotInput } from './walletSnapshot.ts'
export {
  approveForExecution,
  dismissIntent,
  executeIntent,
  type ExecuteOptions,
  type ExecuteResult,
  type SettlementAdapter,
} from './execute.ts'
export { applyFillToBook, applyTradeToBucket, spentAgainstCap, type FillableBook } from './applyTrade.ts'
export {
  getLiveSpots,
  setLiveSpots,
  sharesForUsdc,
  spotUsdc,
} from './prices.ts'
