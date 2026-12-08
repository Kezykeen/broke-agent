import {
  createPublicClient,
  decodeEventLog,
  http,
  parseAbiItem,
  type Hash,
} from 'viem'
import { base, baseSepolia } from 'viem/chains'
import {
  appChainId,
  appNetwork,
  rpcUrl,
  treasuryAddress,
  usdcAddress,
} from './config.ts'

const transferEvent = parseAbiItem(
  'event Transfer(address indexed from, address indexed to, uint256 value)',
)

/**
 * Verify an on-chain USDC Transfer to the app treasury from the payer.
 * Returns the transferred amount in micro-USDC (6 decimals).
 */
export async function verifyUsdcDeposit(input: {
  txHash: string
  payer: string
  minAmountMicro: bigint
}): Promise<{ amountMicro: bigint }> {
  const treasury = treasuryAddress()
  if (!treasury) {
    throw new Error(
      'TREASURY_ADDRESS not configured — cannot verify on-chain budget deposits',
    )
  }
  const payer = input.payer.toLowerCase() as `0x${string}`
  if (!/^0x[a-f0-9]{40}$/.test(payer)) {
    throw new Error('Invalid payer address')
  }
  if (!/^0x[a-f0-9]{64}$/.test(input.txHash.toLowerCase())) {
    throw new Error('Invalid deposit tx hash')
  }

  const chain = appNetwork() === 'base' ? base : baseSepolia
  const client = createPublicClient({
    chain,
    transport: http(rpcUrl()),
  })

  const receipt = await client.getTransactionReceipt({
    hash: input.txHash as Hash,
  })
  if (receipt.status !== 'success') {
    throw new Error('Deposit transaction failed on-chain')
  }
  if (client.chain.id !== appChainId()) {
    throw new Error(`RPC chain mismatch (expected ${appChainId()})`)
  }

  const usdc = usdcAddress().toLowerCase()
  let total = 0n
  for (const log of receipt.logs) {
    if (log.address.toLowerCase() !== usdc) continue
    try {
      const decoded = decodeEventLog({
        abi: [transferEvent],
        data: log.data,
        topics: log.topics,
      })
      if (decoded.eventName !== 'Transfer') continue
      const { from, to, value } = decoded.args as {
        from: `0x${string}`
        to: `0x${string}`
        value: bigint
      }
      if (from.toLowerCase() !== payer) continue
      if (to.toLowerCase() !== treasury.toLowerCase()) continue
      total += value
    } catch {
      /* not a Transfer log */
    }
  }

  if (total < input.minAmountMicro) {
    throw new Error(
      `No qualifying USDC transfer to treasury (found ${total}, need ≥ ${input.minAmountMicro})`,
    )
  }
  return { amountMicro: total }
}
