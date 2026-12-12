// Wallets allowed to see the admin page (/app/admin) and call /api/admin/*.
// Browser-safe: no Node or database imports, so the web app imports this same
// list to decide whether to show the Admin nav item. The server is what
// enforces it: every /api/admin call also needs a valid wallet signature from
// one of these addresses.
//
// Add addresses lowercase or checksummed; they are compared lowercase.
export const ADMIN_WALLETS: readonly string[] = [
  '0x0621abacef80907a3efcf9ead590551b6aa0f3c8', // Alex
  '0x62888cBd4A803b42F584144187E19Af45F17E71D',
  '0x5928762747c19078fbdc0fbaee09c6820c113986',
]

export function isAdminWallet(address: string | null | undefined): boolean {
  if (!address) return false
  const a = address.trim().toLowerCase()
  return ADMIN_WALLETS.some((w) => w.trim().toLowerCase() === a)
}
