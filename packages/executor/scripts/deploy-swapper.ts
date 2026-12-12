/**
 * Deploy SpendSwapper to Base mainnet from the server wallet (SPENDER_PRIVATE_KEY).
 * The server wallet becomes both owner and operator (the only caller of buy()).
 *
 *   node --experimental-strip-types scripts/deploy-swapper.ts          # preview: address, cost
 *   node --experimental-strip-types scripts/deploy-swapper.ts --send   # deploy
 *
 * Then set SPEND_SWAPPER_ADDRESS=<printed address> on Vercel and the Render worker.
 */
import { createPublicClient, createWalletClient, encodeDeployData, formatEther, http } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { base } from 'viem/chains'
import { spendSwapperAbi, spendSwapperBytecode } from '../src/spendSwapperArtifact.ts'

const MANAGER = '0xf85210B21cC50302F477BA56686d2019dC9b67Ad' as const
const ROUTER = '0x2626664c2603336E57B271c5C0b26F421741e481' as const

const pk = process.env.SPENDER_PRIVATE_KEY as `0x${string}` | undefined
if (!pk) throw new Error('SPENDER_PRIVATE_KEY is not set')
const account = privateKeyToAccount(pk)
const rpc = process.env.BASE_RPC_URL || 'https://mainnet.base.org'
const pub = createPublicClient({ chain: base, transport: http(rpc) })

const data = encodeDeployData({
  abi: spendSwapperAbi,
  bytecode: spendSwapperBytecode,
  args: [MANAGER, ROUTER, account.address],
})
const [gas, gasPrice, balance] = await Promise.all([
  pub.estimateGas({ account: account.address, data }),
  pub.getGasPrice(),
  pub.getBalance({ address: account.address }),
])
console.log(`deployer/operator ${account.address} (holds ${formatEther(balance)} ETH)`)
console.log(`estimated cost    ${formatEther(gas * gasPrice)} ETH (${gas} gas)`)

if (process.argv[2] !== '--send') {
  console.log('\nPreview only. Add --send to deploy.')
  process.exit(0)
}

const wallet = createWalletClient({ account, chain: base, transport: http(rpc) })
const hash = await wallet.deployContract({
  abi: spendSwapperAbi,
  bytecode: spendSwapperBytecode,
  args: [MANAGER, ROUTER, account.address],
})
const receipt = await pub.waitForTransactionReceipt({ hash })
console.log(`\n${receipt.status}: https://basescan.org/tx/${hash}`)
console.log(`SPEND_SWAPPER_ADDRESS=${receipt.contractAddress}`)
