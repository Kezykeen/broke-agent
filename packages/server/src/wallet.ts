import {
  paymasterUrl,
  appChainId,
  appNetwork,
  spenderAddress,
  treasuryAddress,
  usdcAddress,
} from './config.ts'
import type { ApiResult, WalletConfigResponse } from './types.ts'

function json(status: number, body: unknown): ApiResult {
  return { status, body }
}

export async function handleWalletApi(
  method: string,
  pathname: string,
): Promise<ApiResult> {
  if (method !== 'GET') return json(405, { error: 'method not allowed' })

  const path = pathname.replace(/\/+$/, '') || '/'

  if (path === '/api/wallet/health') {
    return json(200, {
      ok: true,
      service: 'broke-agent-wallet',
      asOf: new Date().toISOString(),
    })
  }

  if (path === '/api/wallet/config') {
    const spender = spenderAddress()
    const treasury = treasuryAddress()
    const body: WalletConfigResponse = {
      ok: true,
      network: appNetwork(),
      chainId: appChainId(),
      usdc: usdcAddress(),
      spender,
      spenderConfigured: Boolean(spender),
      treasury,
      treasuryConfigured: Boolean(treasury),
      paymasterUrl: paymasterUrl(),
      asOf: new Date().toISOString(),
    }
    return json(200, body)
  }

  return json(404, { error: `unknown wallet route ${path}` })
}
