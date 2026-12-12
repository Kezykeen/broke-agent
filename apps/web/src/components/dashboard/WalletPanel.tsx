import { PortfolioActivity } from './PortfolioActivity'
import { PortfolioSummary } from './PortfolioSummary'

/** Wallet figures used on Portfolio. */
export function WalletPanel() {
  return (
    <div className="space-y-4">
      <PortfolioSummary />
      <PortfolioActivity />
    </div>
  )
}
