import { http, createConfig } from 'wagmi'
import { base, baseSepolia } from 'wagmi/chains'
import { baseAccount } from 'wagmi/connectors'

/** Coinbase/Base modal needs an absolute logo URL — relative paths often show blank. */
function absoluteAppLogoUrl() {
  if (typeof window === 'undefined') return undefined
  return `${window.location.origin}/favicon.svg`
}

/**
 * Base first — Base Account spend permissions are refused on Sepolia for many
 * accounts (keys.coinbase.com: "This chain is not supported").
 */
export const wagmiConfig = createConfig({
  chains: [base, baseSepolia],
  connectors: [
    baseAccount({
      appName: 'Broke-Agent',
      appLogoUrl: absoluteAppLogoUrl(),
    }),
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
