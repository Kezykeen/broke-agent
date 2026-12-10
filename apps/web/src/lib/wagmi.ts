import { http, createConfig } from 'wagmi'
import { base, baseSepolia } from 'wagmi/chains'
import { baseAccount, injected } from 'wagmi/connectors'

/** Coinbase/Base modal needs an absolute logo URL — relative paths often show blank. */
function absoluteAppLogoUrl() {
  if (typeof window === 'undefined') return undefined
  return `${window.location.origin}/favicon.svg`
}

/**
 * Base Account first (spend permissions), then injected fallback.
 * EIP-6963 discovery adds installed extensions (MetaMask, Rabby, …) as
 * their own connectors alongside these.
 */
export const wagmiConfig = createConfig({
  chains: [base, baseSepolia],
  connectors: [
    baseAccount({
      appName: 'Broke-Agent',
      appLogoUrl: absoluteAppLogoUrl(),
    }),
    injected({ shimDisconnect: true }),
  ],
  transports: {
    [base.id]: http('https://mainnet.base.org'),
    [baseSepolia.id]: http('https://sepolia.base.org'),
  },
  multiInjectedProviderDiscovery: true,
})

declare module 'wagmi' {
  interface Register {
    config: typeof wagmiConfig
  }
}
