import { http, createConfig } from 'wagmi'
import { base, baseSepolia } from 'wagmi/chains'
import { baseAccount } from 'wagmi/connectors'

/** Free public RPCs — Base Account on Sepolia for demos, Base for prod. */
export const wagmiConfig = createConfig({
  chains: [baseSepolia, base],
  connectors: [
    baseAccount({
      appName: 'Broke-Agent',
      appLogoUrl: '/favicon.svg',
    }),
  ],
  transports: {
    [baseSepolia.id]: http('https://sepolia.base.org'),
    [base.id]: http('https://mainnet.base.org'),
  },
  multiInjectedProviderDiscovery: true,
})

declare module 'wagmi' {
  interface Register {
    config: typeof wagmiConfig
  }
}
