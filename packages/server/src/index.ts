/**
 * Browser-safe + shared surface. Heavy HTTP/DB handlers live in `./http`
 * so Vite client code never pulls Node (`@broke-agent/db`) via this barrel.
 */
export {
  buildAuthMessage,
  requireWalletAuth,
  AUTH_TTL_SEC,
} from './walletAuth.ts'
export { ADMIN_WALLETS, isAdminWallet } from './adminWallets.ts'
export {
  cdpConfigured,
  paymasterUrl,
  appChainId,
  appNetwork,
  spenderAddress,
  usdcAddress,
  rpcUrl,
  x402AllowBudgetSettlement,
} from './config.ts'
export type {
  ApiResult,
  WalletConfigResponse,
  X402PayKind,
  X402PayRequest,
  X402PayResponse,
  X402StatusResponse,
} from './types.ts'
