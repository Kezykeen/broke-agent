export const queryKeys = {
  market: {
    all: ['market'] as const,
    bootstrap: (symbols?: string[]) =>
      [...queryKeys.market.all, 'bootstrap', symbols?.join(',') ?? 'default'] as const,
    quote: (symbol: string) => [...queryKeys.market.all, 'quote', symbol] as const,
    series: (symbols: string[], range: string) =>
      [...queryKeys.market.all, 'series', range, symbols.join(',')] as const,
    metrics: (symbol: string) =>
      [...queryKeys.market.all, 'metrics', symbol] as const,
    filing: (symbol: string) => [...queryKeys.market.all, 'filing', symbol] as const,
    health: () => [...queryKeys.market.all, 'health'] as const,
  },
  book: {
    all: ['book'] as const,
    state: (userId: string) =>
      [...queryKeys.book.all, 'state', userId.toLowerCase()] as const,
    region: () => [...queryKeys.book.all, 'region'] as const,
  },
  wallet: {
    all: ['wallet'] as const,
    config: () => [...queryKeys.wallet.all, 'config'] as const,
    usdc: (address?: string, chainId?: number) =>
      [...queryKeys.wallet.all, 'usdc', address ?? 'none', chainId ?? 0] as const,
    spendPermission: (account?: string, hash?: string) =>
      [...queryKeys.wallet.all, 'spend', account ?? 'none', hash ?? 'none'] as const,
  },
  x402: {
    all: ['x402'] as const,
    status: () => [...queryKeys.x402.all, 'status'] as const,
  },
  admin: {
    all: ['admin'] as const,
    overview: (userId: string) =>
      [...queryKeys.admin.all, 'overview', userId.toLowerCase()] as const,
    commands: (userId: string) =>
      [...queryKeys.admin.all, 'commands', userId.toLowerCase()] as const,
    trades: (userId: string) =>
      [...queryKeys.admin.all, 'trades', userId.toLowerCase()] as const,
    errors: (userId: string, level: string) =>
      [...queryKeys.admin.all, 'errors', userId.toLowerCase(), level] as const,
  },
  insights: {
    all: ['insights'] as const,
    newsWatch: (symbols: string[]) =>
      [...queryKeys.insights.all, 'news', symbols.join(',')] as const,
    research: (symbols: string[]) =>
      [...queryKeys.insights.all, 'research', symbols.join(',')] as const,
    scores: (userId: string) =>
      [...queryKeys.insights.all, 'scores', userId.toLowerCase()] as const,
    decisions: (userId: string) =>
      [...queryKeys.insights.all, 'decisions', userId.toLowerCase()] as const,
  },
}
