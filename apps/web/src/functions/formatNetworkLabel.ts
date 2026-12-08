/** User-facing chain name from config slug. */
export function formatNetworkLabel(network: string | undefined): string {
  const raw = (network ?? 'base-sepolia').toLowerCase()
  if (raw === 'base' || raw === 'mainnet') return 'Base'
  if (raw === 'base-sepolia' || raw === 'sepolia') return 'Base Sepolia'
  return network ?? 'Base'
}
