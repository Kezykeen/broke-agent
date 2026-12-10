import { createPublicClient, erc20Abi, http } from 'viem'
import {
  executionChain,
  executionRpcUrl,
  executionUsdc,
} from './chainEnv.ts'

/** Live USDC balance for a wallet on the configured Base network. */
export async function readChainUsdcBalance(
  address: `0x${string}`,
): Promise<bigint> {
  const client = createPublicClient({
    chain: executionChain(),
    transport: http(executionRpcUrl()),
  })
  return client.readContract({
    address: executionUsdc(),
    abi: erc20Abi,
    functionName: 'balanceOf',
    args: [address],
  })
}
