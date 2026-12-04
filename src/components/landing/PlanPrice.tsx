import { useTweenNumber } from '../../hooks/useTweenNumber'
import type { PricingPlan } from '../../data/landing'

type Billing = 'monthly' | 'annual'

export function PlanPrice({
  plan,
  billing,
}: {
  plan: PricingPlan
  billing: Billing
}) {
  if (plan.amount) {
    return <TweenPrice amount={plan.amount[billing]} />
  }

  return (
    <span className="font-mono text-4xl font-semibold tracking-tight text-fg tabular-nums sm:text-5xl">
      {plan.price[billing]}
    </span>
  )
}

function TweenPrice({ amount }: { amount: number }) {
  const display = useTweenNumber(amount, 480)

  return (
    <span className="font-mono text-4xl font-semibold tracking-tight text-fg tabular-nums sm:text-5xl">
      ${Math.round(display)}
    </span>
  )
}
