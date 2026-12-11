/** Compact checksum-style display for a connected wallet. */
export function formatWalletAddress(address: string | undefined): string {
  if (!address) return 'Not connected'
  if (address.length < 12) return address
  return `${address.slice(0, 6)}…${address.slice(-4)}`
}
