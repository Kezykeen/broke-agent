import { PortfolioActivity } from './PortfolioActivity'
import { PortfolioSummary } from './PortfolioSummary'
import { YourStocksCard } from './YourStocksCard'

/**
 * Portfolio: what the wallet holds, then the stocks, then the quieter
 * trading and data figures.
 */
export function PortfolioPanel() {
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-5 animate-fade-in">
      <PortfolioSummary />
      <YourStocksCard />
      <PortfolioActivity />
    </div>
  )
}
