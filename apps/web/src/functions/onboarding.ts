// Getting started checklist (usability plan): each item ticks itself off from
// real state, so users can finish later without the app remembering clicks.
import type { BookContextValue } from '../providers/bookContext'
import { appPath, planPath } from '../data/dashboardNav'
import { openPlans } from './bookPlans'

export type ChecklistItem = {
  id: 'wallet' | 'plan' | 'spend' | 'usdc' | 'review'
  label: string
  hint: string
  done: boolean
  /** Where to go to finish it. */
  to: string
}

const MOVED_ON = new Set(['submitting', 'submitted', 'confirmed', 'failed', 'rejected', 'expired'])

export function gettingStarted(book: Pick<
  BookContextValue,
  'userId' | 'buckets' | 'spendByBucket' | 'spendPermissionOnChain' | 'chainUsdcBalance' | 'intents'
>): ChecklistItem[] {
  const plans = openPlans(book.buckets)
  const planTo = plans[0] ? planPath(plans[0].id) : planPath()
  return [
    {
      id: 'wallet',
      label: 'Wallet connected',
      hint: 'Your money stays in your own wallet.',
      done: Boolean(book.userId && book.userId !== 'anon'),
      to: appPath('overview'),
    },
    {
      id: 'plan',
      label: 'Plan created',
      hint: 'Pick stocks and how much of your budget goes to each.',
      done: plans.some((p) => p.usdcTotal > 0n),
      to: planPath(),
    },
    {
      id: 'spend',
      label: 'Spend limit signed',
      hint: 'Lets the app swap USDC for your plan\'s stocks, up to your limit.',
      done: book.spendPermissionOnChain || Object.values(book.spendByBucket ?? {}).some(Boolean),
      to: planTo,
    },
    {
      id: 'usdc',
      label: 'USDC on Base',
      hint: 'Trades are paid in USDC. You pay gas from your wallet.',
      done: book.chainUsdcBalance != null && book.chainUsdcBalance > 0n,
      to: planTo,
    },
    {
      id: 'review',
      label: 'First suggestion reviewed',
      hint: 'Approve or dismiss one in Approvals.',
      done: book.intents.some((i) => i.route === 'execute' || MOVED_ON.has(i.state)),
      to: appPath('approvals'),
    },
  ]
}
