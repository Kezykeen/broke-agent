import { WalletPanel } from './WalletPanel'
import { YourStocksCard } from './YourStocksCard'

/**
 * Portfolio (was Wallet): what you own, then your wallet itself (USDC, spend
 * limit, data budget). The trade history lives on the Trades tab.
 */
export function PortfolioPanel() {
  return (
    <div className="space-y-5 animate-fade-in">
      <YourStocksCard />
      <section aria-labelledby="portfolio-wallet" className="space-y-3">
        <h2 id="portfolio-wallet" className="text-lg font-semibold tracking-tight text-fg">
          Wallet and spend limit
        </h2>
        <WalletPanel />
      </section>
    </div>
  )
}
