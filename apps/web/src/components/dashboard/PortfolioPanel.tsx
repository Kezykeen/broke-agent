import { useRef } from 'react'
import { TradeHistoryCard } from './TradeHistoryCard'
import { WalletPanel } from './WalletPanel'
import { YourStocksCard } from './YourStocksCard'

/**
 * Portfolio (was Wallet): what you own, every trade you went ahead with, then
 * your wallet itself (USDC, spend limit, data budget).
 */
export function PortfolioPanel() {
  const walletRef = useRef<HTMLElement>(null)
  return (
    <div className="space-y-5 animate-fade-in">
      <YourStocksCard />
      <TradeHistoryCard
        onRenew={() => walletRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
      />
      <section ref={walletRef} aria-labelledby="portfolio-wallet" className="scroll-mt-4 space-y-3">
        <h2 id="portfolio-wallet" className="text-lg font-semibold tracking-tight text-fg">
          Wallet and spend limit
        </h2>
        <WalletPanel />
      </section>
    </div>
  )
}
