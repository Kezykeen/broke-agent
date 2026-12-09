// Settings read from environment variables, with safe defaults where one exists.
// See packages/research/README.md for what each one does.

export interface ResearchEnv {
  baseRpcUrl: string;
  multicallAddress: `0x${string}`;
  usdcAddress: `0x${string}`;
  quoterAddress: `0x${string}`;          // Uniswap v3 QuoterV2 on Base
  quoterFeeTiers: number[];
  navMaxAgeSec: number;                  // older NAV counts as stale
  alphaVantageKey?: string;
  alphaVantageDailyLimit: number;
  secUserAgent: string;
  universeSize: number;
  benchmarkSymbol: string;
}

const num = (v: string | undefined, d: number) => (v && Number.isFinite(Number(v)) ? Number(v) : d);
const addr = (v: string | undefined, d: string) => (v?.trim() || d) as `0x${string}`;

export function researchEnv(e: Record<string, string | undefined> = process.env): ResearchEnv {
  return {
    baseRpcUrl: e.BASE_RPC_URL?.trim() || 'https://mainnet.base.org',
    multicallAddress: addr(e.MULTICALL3_ADDRESS, '0xcA11bde05977b3631167028862bE2a173976CA11'),
    usdcAddress: addr(e.BASE_USDC_ADDRESS, '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913'),
    quoterAddress: addr(e.DEX_QUOTER_ADDRESS, '0x3d4e44Eb1374240CE5F1B871ab261CD16335B76a'),
    quoterFeeTiers: (e.DEX_FEE_TIERS ?? '500,3000,10000').split(',').map(Number).filter(Boolean),
    navMaxAgeSec: num(e.NAV_MAX_AGE_SEC, 4 * 24 * 3600),
    alphaVantageKey: e.ALPHA_VANTAGE_API_KEY?.trim() || undefined,
    alphaVantageDailyLimit: num(e.ALPHA_VANTAGE_DAILY_LIMIT, 25),
    secUserAgent: e.SEC_USER_AGENT?.trim() || 'BrokeAgent research bot (set SEC_USER_AGENT to name and email)',
    universeSize: num(e.UNIVERSE_SIZE, 20),
    benchmarkSymbol: e.BENCHMARK_SYMBOL?.trim() || 'SPY',
  };
}
