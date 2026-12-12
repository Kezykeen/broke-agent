import { TradeHistoryCard } from './TradeHistoryCard'

/** Trades: every buy and sell across all plans, completed or not, with filters. */
export function TradesPanel() {
  return (
    <div className="space-y-5 animate-fade-in">
      <TradeHistoryCard />
    </div>
  )
}
