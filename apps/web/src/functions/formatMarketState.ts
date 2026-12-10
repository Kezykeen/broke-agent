/** Human label for Yahoo / derived session state on quote cards. */
export function formatMarketState(state: string): string {
  switch (state.toUpperCase()) {
    case 'REGULAR':
      return 'Open'
    case 'PRE':
    case 'PREPRE':
      return 'Pre-market'
    case 'POST':
    case 'POSTPOST':
      return 'After hours'
    case 'CLOSED':
      return 'Closed'
    default:
      return state
  }
}
