export type Priority = {
  id: string
  label: string
  done: boolean
}

export type Decision = {
  id: string
  ticker: string
  action: 'BUY' | 'HOLD' | 'SELL'
  score: number
  reason: string
  status: 'Settled' | 'Pending' | 'Blocked'
  time: string
}

export type Holding = {
  ticker: string
  name: string
  allocation: number
  pnl: string
  positive: boolean
}

export const portfolioSeries = [
  { month: 'Jan', value: 18.2 },
  { month: 'Feb', value: 19.4 },
  { month: 'Mar', value: 21.1 },
  { month: 'Apr', value: 20.6 },
  { month: 'May', value: 23.8 },
  { month: 'Jun', value: 26.4 },
]

export const initialPriorities: Priority[] = [
  { id: 'p1', label: 'Approve NVDA buy', done: true },
  { id: 'p2', label: 'Set risk to Moderate', done: true },
  { id: 'p3', label: 'Review blocked AAPL idea', done: false },
  { id: 'p4', label: 'Top up data budget (48 USDC)', done: false },
]

export const kpis = [
  { label: 'Portfolio value', value: '$26.4k', delta: '+8.4%', positive: true },
  { label: 'Open ideas', value: '12', delta: '+3', positive: true },
  { label: 'Avg score', value: '0.79', delta: '+0.04', positive: true },
  { label: 'Data spend / 24h', value: '3.2 USDC', delta: '−0.4', positive: true },
]

export const holdings: Holding[] = [
  { ticker: 'NVDA', name: 'NVIDIA', allocation: 28, pnl: '+12.4%', positive: true },
  { ticker: 'AAPL', name: 'Apple', allocation: 22, pnl: '+3.1%', positive: true },
  { ticker: 'MSFT', name: 'Microsoft', allocation: 18, pnl: '−1.2%', positive: false },
  { ticker: 'TSLA', name: 'Tesla', allocation: 14, pnl: '+6.8%', positive: true },
]

export const decisions: Decision[] = [
  {
    id: 'dec-1042',
    ticker: 'NVDA',
    action: 'BUY',
    score: 0.84,
    reason: 'Strong earnings and solid news',
    status: 'Settled',
    time: '09:14',
  },
  {
    id: 'dec-1043',
    ticker: 'META',
    action: 'HOLD',
    score: 0.61,
    reason: 'Mixed company filing; score too low',
    status: 'Settled',
    time: '09:02',
  },
  {
    id: 'dec-1044',
    ticker: 'AAPL',
    action: 'BUY',
    score: 0.72,
    reason: 'Waiting for your approval',
    status: 'Pending',
    time: '08:51',
  },
  {
    id: 'dec-1045',
    ticker: 'AMD',
    action: 'SELL',
    score: 0.33,
    reason: 'Blocked: too much in chip stocks',
    status: 'Blocked',
    time: '08:40',
  },
]

export const buckets = [
  { stage: 'Core', count: 42, width: '100%' },
  { stage: 'Growth', count: 28, width: '67%' },
  { stage: 'Explore', count: 16, width: '38%' },
  { stage: 'Cash USDC', count: 9, width: '21%' },
]
