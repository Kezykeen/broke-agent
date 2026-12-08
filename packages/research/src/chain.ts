// On-chain reads on Base, all in one multicall: free contract calls, no gas.
//
// What is verified against the Base docs (docs.base.org/specifications/b20/
// tokenized-stocks-on-base): the Chainlink NAV feed is a standard V3
// aggregator returning 8 decimals; the token exposes uiMultiplier(),
// newUIMultiplier() and effectiveAt() in WAD (18 decimals).
//
// What is NOT in those docs: which DEX pools hold these tokens. We ask the
// Uniswap v3 QuoterV2 on Base at three fee tiers and take the best answer.
// Point DEX_QUOTER_ADDRESS elsewhere if liquidity turns out to live on another DEX.
import { createPublicClient, http, type PublicClient } from 'viem';
import { base } from 'viem/chains';
import type { ResearchEnv } from './env.ts';

export const feedAbi = [
  { type: 'function', name: 'latestRoundData', stateMutability: 'view', inputs: [], outputs: [
    { name: 'roundId', type: 'uint80' }, { name: 'answer', type: 'int256' }, { name: 'startedAt', type: 'uint256' },
    { name: 'updatedAt', type: 'uint256' }, { name: 'answeredInRound', type: 'uint80' }] },
] as const;

export const b20Abi = [
  { type: 'function', name: 'uiMultiplier', stateMutability: 'view', inputs: [], outputs: [{ type: 'uint256' }] },
  { type: 'function', name: 'newUIMultiplier', stateMutability: 'view', inputs: [], outputs: [{ type: 'uint256' }] },
  { type: 'function', name: 'effectiveAt', stateMutability: 'view', inputs: [], outputs: [{ type: 'uint256' }] },
] as const;

// QuoterV2 is nonpayable on paper but never writes; marked 'view' so it can sit in a read multicall.
export const quoterAbi = [
  { type: 'function', name: 'quoteExactInputSingle', stateMutability: 'view', inputs: [{ name: 'params', type: 'tuple', components: [
    { name: 'tokenIn', type: 'address' }, { name: 'tokenOut', type: 'address' }, { name: 'amountIn', type: 'uint256' },
    { name: 'fee', type: 'uint24' }, { name: 'sqrtPriceLimitX96', type: 'uint160' }] }],
    outputs: [{ name: 'amountOut', type: 'uint256' }, { name: 'sqrtPriceX96After', type: 'uint160' },
      { name: 'initializedTicksCrossed', type: 'uint32' }, { name: 'gasEstimate', type: 'uint256' }] },
] as const;

export function baseClient(env: ResearchEnv): PublicClient {
  return createPublicClient({ chain: base, transport: http(env.baseRpcUrl) }) as PublicClient;
}

export interface TokenReadRequest {
  address: `0x${string}`;
  navFeedAddress: `0x${string}` | null;
  side: 'buy' | 'sell';
  amountIn: bigint;              // micro-USDC for a buy, token units for a sell
}

export interface TokenRead {
  nav: { answer: bigint; updatedAt: bigint } | null;
  multiplierWad: bigint | null;
  pendingMultiplierWad: bigint | null;
  effectiveAt: bigint | null;
  amountOut: bigint | null;      // best quote across fee tiers, null if no pool answered
  blockNumber: bigint;
}

export async function readTokens(client: PublicClient, env: ResearchEnv, reqs: TokenReadRequest[]): Promise<TokenRead[]> {
  const tiers = env.quoterFeeTiers;
  const per = 4 + tiers.length;
  const contracts = reqs.flatMap((r) => {
    const [tokenIn, tokenOut] = r.side === 'buy' ? [env.usdcAddress, r.address] : [r.address, env.usdcAddress];
    return [
      { address: r.navFeedAddress ?? r.address, abi: feedAbi, functionName: 'latestRoundData' } as const,
      { address: r.address, abi: b20Abi, functionName: 'uiMultiplier' } as const,
      { address: r.address, abi: b20Abi, functionName: 'newUIMultiplier' } as const,
      { address: r.address, abi: b20Abi, functionName: 'effectiveAt' } as const,
      ...tiers.map((fee) => ({ address: env.quoterAddress, abi: quoterAbi, functionName: 'quoteExactInputSingle',
        args: [{ tokenIn, tokenOut, amountIn: r.amountIn, fee, sqrtPriceLimitX96: 0n }] } as const)),
    ];
  });
  const [blockNumber, results] = await Promise.all([
    client.getBlockNumber(),
    client.multicall({ contracts, allowFailure: true, multicallAddress: env.multicallAddress }),
  ]);
  const ok = <T>(i: number): T | null => (results[i]?.status === 'success' ? (results[i].result as T) : null);

  return reqs.map((r, k) => {
    const o = k * per;
    const round = r.navFeedAddress ? ok<readonly [bigint, bigint, bigint, bigint, bigint]>(o) : null;
    const outs = tiers.map((_, t) => ok<readonly [bigint, bigint, number, bigint]>(o + 4 + t)?.[0] ?? null)
      .filter((x): x is bigint => x !== null && x > 0n);
    return {
      nav: round && round[1] > 0n ? { answer: round[1], updatedAt: round[3] } : null,
      multiplierWad: ok<bigint>(o + 1),
      pendingMultiplierWad: ok<bigint>(o + 2),
      effectiveAt: ok<bigint>(o + 3),
      amountOut: outs.length ? outs.reduce((a, b) => (b > a ? b : a)) : null,
      blockNumber,
    };
  });
}
