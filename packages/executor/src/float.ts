import {
  createPublicClient,
  createWalletClient,
  erc20Abi,
  http,
  formatUnits,
} from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import {
  executionChain,
  executionRpcUrl,
  executionUsdc,
  floatFunderPrivateKey,
  floatTargetMicro,
  spenderAddress,
  spenderPrivateKey,
} from './chainEnv.ts'

export type FloatStatus = {
  spender: string | null
  balanceMicro: string
  balanceUsdc: string
  targetMicro: string
  belowTarget: boolean
  network: string
}

export async function reportFloatStatus(): Promise<FloatStatus> {
  const spender = spenderAddress()
  const target = floatTargetMicro()
  const chain = executionChain()
  if (!spender) {
    return {
      spender: null,
      balanceMicro: '0',
      balanceUsdc: '0',
      targetMicro: target.toString(),
      belowTarget: true,
      network: chain.name,
    }
  }
  const client = createPublicClient({
    chain,
    transport: http(executionRpcUrl()),
  })
  const balance = await client.readContract({
    address: executionUsdc(),
    abi: erc20Abi,
    functionName: 'balanceOf',
    args: [spender],
  })
  return {
    spender,
    balanceMicro: balance.toString(),
    balanceUsdc: formatUnits(balance, 6),
    targetMicro: target.toString(),
    belowTarget: balance < target,
    network: chain.name,
  }
}

/**
 * Optional auto top-up: move USDC from FLOAT_FUNDER_PRIVATE_KEY → spender
 * when below FLOAT_TARGET_USDC. Fail closed / skip when keys missing.
 */
export async function maybeTopUpFloat(
  status?: FloatStatus,
): Promise<Record<string, unknown>> {
  const current = status ?? (await reportFloatStatus())
  if (!current.belowTarget) {
    return { skipped: true, reason: 'float already at or above target', ...current }
  }
  const funderKey = floatFunderPrivateKey()
  const spender = spenderAddress()
  if (!funderKey || !spender) {
    return {
      skipped: true,
      reason:
        'FLOAT_FUNDER_PRIVATE_KEY or SPENDER_ADDRESS missing — fund the spender USDC manually',
      ...current,
    }
  }
  // Don't require CDP for ERC-20 transfer; CDP is for x402 facilitator.
  void spenderPrivateKey

  const target = floatTargetMicro()
  const need = target - BigInt(current.balanceMicro)
  if (need <= 0n) {
    return { skipped: true, reason: 'nothing to top up', ...current }
  }

  const account = privateKeyToAccount(funderKey)
  const chain = executionChain()
  const publicClient = createPublicClient({
    chain,
    transport: http(executionRpcUrl()),
  })
  const walletClient = createWalletClient({
    account,
    chain,
    transport: http(executionRpcUrl()),
  })

  const funderBal = await publicClient.readContract({
    address: executionUsdc(),
    abi: erc20Abi,
    functionName: 'balanceOf',
    args: [account.address],
  })
  if (funderBal < need) {
    return {
      skipped: true,
      reason: `funder USDC too low (have ${funderBal}, need ${need})`,
      ...current,
    }
  }

  const hash = await walletClient.writeContract({
    address: executionUsdc(),
    abi: erc20Abi,
    functionName: 'transfer',
    args: [spender, need],
    chain,
    account,
  })
  await publicClient.waitForTransactionReceipt({ hash })
  const after = await reportFloatStatus()
  return {
    skipped: false,
    txHash: hash,
    toppedUpMicro: need.toString(),
    ...after,
  }
}
