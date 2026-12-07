/** companyId → Yahoo / SEC ticker (common liquid names + passthrough). */
export const COMPANY_TO_SYMBOL: Record<string, string> = {
  nvda: 'NVDA',
  aapl: 'AAPL',
  msft: 'MSFT',
  meta: 'META',
  googl: 'GOOGL',
  amzn: 'AMZN',
  tsla: 'TSLA',
  'brk-b': 'BRK.B',
}

/** Default bootstrap symbols when the client omits ?symbols= */
export const MARKET_SYMBOLS = ['NVDA', 'AAPL', 'MSFT', 'META'] as const

export function symbolForCompany(companyId: string): string {
  return COMPANY_TO_SYMBOL[companyId] ?? companyId.toUpperCase().replace(/-/g, '.')
}

export function companyForSymbol(symbol: string): string {
  const upper = symbol.toUpperCase()
  const hit = Object.entries(COMPANY_TO_SYMBOL).find(([, s]) => s === upper)
  return hit?.[0] ?? upper.toLowerCase().replace(/\./g, '-')
}
