/**
 * End-to-end check of SpendSwapper against live Base mainnet state, using eth_simulateV1.
 * Nothing is sent: the deploy, the user's approval and the buys all run in a simulated block.
 *
 *   node --experimental-strip-types scripts/simulate-swapper.ts [user] [rpc]
 *
 * Checks:
 *  1. a buy whose swap fails (impossible minimum) reverts whole: the user's USDC doesn't move
 *  2. only the operator can call buy
 *  3. a $1 buy pulls exactly $1 and the stock token lands in the user's wallet
 *  4. the contract keeps no USDC, no stock token and no router allowance
 */
import {
  createPublicClient,
  encodeDeployData,
  encodeFunctionData,
  erc20Abi,
  formatUnits,
  getContractAddress,
  http,
  pad,
  parseAbi,
  type Address,
} from 'viem'
import { base } from 'viem/chains'
import { spendSwapperAbi, spendSwapperBytecode } from '../src/spendSwapperArtifact.ts'

const user = (process.argv[2] ?? '0x0621abacef80907a3efcf9ead590551b6aa0f3c8') as Address
const rpc = process.argv[3] ?? 'https://mainnet.base.org'
const MANAGER = '0xf85210B21cC50302F477BA56686d2019dC9b67Ad' as const
const ROUTER = '0x2626664c2603336E57B271c5C0b26F421741e481' as const
const USDC = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913' as const
const META = '0xb2000000000000000000008bC8786B856E61707C' as const
// Throwaway addresses; validation is off, so no keys or funds are needed.
const operator = '0x0000000000000000000000000000000000c0ffee' as const
const stranger = '0x000000000000000000000000000000000000beef' as const

const pub = createPublicClient({ chain: base, transport: http(rpc) })
const swapper = getContractAddress({
  from: operator,
  nonce: BigInt(await pub.getTransactionCount({ address: operator })),
})
const now = Math.floor(Date.now() / 1000)
const permission = {
  account: user,
  spender: swapper,
  token: USDC,
  allowance: 5_000_000n,
  period: 604_800,
  start: now - 3600,
  end: now + 604_800,
  salt: BigInt(now),
  extraData: '0x',
} as const
const managerAbi = parseAbi([
  'struct P { address account; address spender; address token; uint160 allowance; uint48 period; uint48 start; uint48 end; uint256 salt; bytes extraData; }',
  'function approve(P p) returns (bool)',
])
const balance = (token: Address, who: Address) => ({
  to: token,
  data: encodeFunctionData({ abi: erc20Abi, functionName: 'balanceOf', args: [who] }),
})
const buy = (from: Address, minOut: bigint) => ({
  from,
  to: swapper,
  data: encodeFunctionData({
    abi: spendSwapperAbi,
    functionName: 'buy',
    args: [permission, '0x', 1_000_000n, META, 3000, minOut, pad('0x01')],
  }),
})

const calls = [
  { from: operator, data: encodeDeployData({ abi: spendSwapperAbi, bytecode: spendSwapperBytecode, args: [MANAGER, ROUTER, operator] }) },
  balance(USDC, user),
  balance(META, user),
  { from: user, to: MANAGER, data: encodeFunctionData({ abi: managerAbi, functionName: 'approve', args: [permission] }) },
  buy(operator, 10n ** 30n),
  balance(USDC, user),
  buy(stranger, 0n),
  buy(operator, 1n),
  balance(USDC, user),
  balance(META, user),
  balance(USDC, swapper),
  balance(META, swapper),
  { to: USDC, data: encodeFunctionData({ abi: erc20Abi, functionName: 'allowance', args: [swapper, ROUTER] }) },
]
type SimCall = { status: string; returnData: `0x${string}`; gasUsed: string; error?: { message?: string } }
const [block] = (await pub.request({
  method: 'eth_simulateV1' as never,
  params: [{ validation: false, blockStateCalls: [{ calls }] }, 'latest'] as never,
})) as [{ calls: SimCall[] }]
const r = block.calls
const n = (i: number) => BigInt(r[i]!.returnData)

let failed = 0
function check(name: string, ok: boolean, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`)
  if (!ok) failed++
}
console.log(`user ${user}: ${formatUnits(n(1), 6)} USDC, ${formatUnits(n(2), 8)} META`)
check('contract deploys', r[0]!.status === '0x1')
check('user approves a permission naming it', r[3]!.status === '0x1')
check('failed swap reverts the whole buy', r[4]!.status === '0x0', r[4]!.error?.message)
check('…and the user keeps their USDC', n(5) === n(1))
check('stranger cannot call buy', r[6]!.status === '0x0')
check('$1 buy succeeds', r[7]!.status === '0x1', `${BigInt(r[7]!.gasUsed)} gas ${r[7]!.error?.message ?? ''}`)
check('user paid exactly $1', n(1) - n(8) === 1_000_000n, formatUnits(n(1) - n(8), 6))
check('user received META', n(9) > n(2), `+${formatUnits(n(9) - n(2), 8)}`)
check('contract holds no USDC or META', n(10) === 0n && n(11) === 0n)
check('contract left no router allowance', n(12) === 0n)
console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed')
process.exit(failed ? 1 : 0)
