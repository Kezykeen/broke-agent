import { handleMarketApi } from '@broke-agent/marketdata'
import { handleAdminApi } from './admin.ts'
import { handleBookStateApi } from './bookState.ts'
import { handleInsightsApi } from './news.ts'
import { handleTradesApi } from './trades.ts'
import { handleWalletApi } from './wallet.ts'
import { handleWalletSession } from './walletSession.ts'
import { handleX402Api } from './x402.ts'
import type { ApiResult } from './types.ts'

export type { ApiResult } from './types.ts'
export type { BookRecord } from './bookStore.ts'
export type {
  WalletConfigResponse,
  X402PayKind,
  X402PayRequest,
  X402PayResponse,
  X402StatusResponse,
} from './types.ts'

/**
 * Unified HTTP router for Vite middleware and Vercel serverless.
 * Book, market, wallet, x402, news, research, scores.
 */
export async function handleAppApi(
  method: string,
  pathname: string,
  searchParams: URLSearchParams,
  bodyText?: string,
  headers?: Record<string, string | string[] | undefined>,
): Promise<ApiResult> {
  const path = pathname.replace(/\/+$/, '') || '/'

  if (path.startsWith('/api/book')) {
    const state = await handleBookStateApi(
      method,
      path,
      searchParams,
      bodyText,
      headers,
    )
    if (state) return state
    return { status: 404, body: { error: `unknown book route ${path}` } }
  }
  if (path.startsWith('/api/market')) {
    return handleMarketApi(method, path, searchParams)
  }
  if (path === '/api/wallet/session') {
    return handleWalletSession(method, headers)
  }
  if (path.startsWith('/api/wallet')) {
    return handleWalletApi(method, path)
  }
  if (path.startsWith('/api/x402')) {
    return handleX402Api(method, path, searchParams, bodyText, headers)
  }
  if (path.startsWith('/api/trades')) {
    const result = await handleTradesApi(
      method,
      path,
      searchParams,
      bodyText,
      headers,
    )
    if (result) return result
    return { status: 404, body: { error: `unknown trades route ${path}` } }
  }
  if (
    path.startsWith('/api/news') ||
    path.startsWith('/api/research') ||
    path.startsWith('/api/scores')
  ) {
    const result = await handleInsightsApi(
      method,
      path,
      searchParams,
      bodyText,
      headers,
    )
    if (result) return result
    return { status: 404, body: { error: `unknown insights route ${path}` } }
  }

  if (path.startsWith('/api/admin')) {
    const result = await handleAdminApi(method, path, searchParams, bodyText, headers)
    if (result) return result
  }

  return { status: 404, body: { error: `unknown api route ${path}` } }
}
