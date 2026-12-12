/**
 * Node/server settle surface — not for the browser barrel.
 * Import from `@broke-agent/executor/onchain`.
 */
export {
  createOnchainSettlement,
  bindSettlement,
  receivedRaw,
  toMicroShares,
  type SettleClients,
  type SettleContext,
  type SettleStep,
  type OnchainSettlementDeps,
} from './settleOnchain.ts'
export {
  chainReceiptReader,
  logTradeEvent,
  recordLandedTrade,
  runTrade,
  spendPermissionFor,
  type ReceiptReader,
  type RunTradeDeps,
  type RunTradeOptions,
  type RunTradeResult,
  type TradeEventFields,
} from './runTrade.ts'
export {
  createDbOnchainSettlement,
  bindDbSettlement,
} from './settleDb.ts'
export { readChainUsdcBalance } from './chainBalance.ts'
export { reportFloatStatus, maybeTopUpFloat, type FloatStatus } from './float.ts'
export {
  executionNetwork,
  executionRpcUrl,
  executionUsdc,
  spenderAddress,
  swapRouterAddress,
} from './chainEnv.ts'
export {
  GAS_ALERT_TRADES,
  GAS_UNITS_PER_TRADE,
  assertGas,
  readSpenderGas,
  spenderWalletAddress,
  type SpenderGasStatus,
} from './preflight.ts'
