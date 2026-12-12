/**
 * Send USDC from the server (spender) wallet back to a user on Base.
 *
 *   node --env-file=../../.env --experimental-strip-types scripts/refund-usdc.ts <to> <amount>          # preview
 *   node --env-file=../../.env --experimental-strip-types scripts/refund-usdc.ts <to> <amount> --send   # send
 */
import {
  createPublicClient,
  createWalletClient,
  erc20Abi,
  formatUnits,
  http,
  isAddress,
  parseUnits,
} from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { base } from 'viem/chains'

const USDC = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913'
const [to, amountArg, flag] = process.argv.slice(2)
if (!to || !isAddress(to) || !amountArg) {
  console.error('usage: refund-usdc.ts <to address> <amount in USDC> [--send]')
  process.exit(1)
}
const pk = process.env.SPENDER_PRIVATE_KEY as `0x${string}` | undefined
if (!pk) throw new Error('SPENDER_PRIVATE_KEY is not set')

const amount = parseUnits(amountArg, 6)
const account = privateKeyToAccount(pk)
const rpc = process.env.BASE_RPC_URL || 'https://mainnet.base.org'
const pub = createPublicClient({ chain: base, transport: http(rpc) })
const balance = await pub.readContract({
  address: USDC,
  abi: erc20Abi,
  functionName: 'balanceOf',
  args: [account.address],
})

console.log(`from   ${account.address} (holds ${formatUnits(balance, 6)} USDC)`)
console.log(`to     ${to}`)
console.log(`amount ${formatUnits(amount, 6)} USDC on Base`)
if (amount > balance) throw new Error('server wallet does not hold that much USDC')
if (flag !== '--send') {
  console.log('\nPreview only. Add --send to transfer.')
  process.exit(0)
}

const wallet = createWalletClient({ account, chain: base, transport: http(rpc) })
const hash = await wallet.writeContract({
  address: USDC,
  abi: erc20Abi,
  functionName: 'transfer',
  args: [to, amount],
})
const receipt = await pub.waitForTransactionReceipt({ hash })
console.log(`\n${receipt.status}: https://basescan.org/tx/${hash}`)
