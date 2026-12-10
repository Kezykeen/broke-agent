import type { Connector } from 'wagmi'

/** Wagmi `baseAccount` connector — required for on-chain spend permissions. */
export function isBaseAccountConnector(connector: Connector): boolean {
  return (
    connector.id === 'baseAccount' ||
    connector.type === 'baseAccount' ||
    connector.name.toLowerCase() === 'base account'
  )
}

export function connectorSupportsSpendLimits(
  connector: Connector | undefined,
): boolean {
  return Boolean(connector && isBaseAccountConnector(connector))
}

/** Prefer EIP-6963 / Base rows; drop duplicate generic `injected` when named wallets exist. */
export function dedupeWalletConnectors(
  connectors: readonly Connector[],
): Connector[] {
  const byKey = new Map<string, Connector>()

  for (const connector of connectors) {
    const rdns =
      'rdns' in connector && typeof connector.rdns === 'string'
        ? connector.rdns
        : null
    const key = rdns ?? connector.id
    const existing = byKey.get(key)
    if (!existing) {
      byKey.set(key, connector)
      continue
    }
    if (existing.id === 'injected' && connector.id !== 'injected') {
      byKey.set(key, connector)
    }
  }

  const list = [...byKey.values()]
  const hasNamedInjected = list.some(
    (c) => c.type === 'injected' && c.id !== 'injected',
  )

  return list
    .filter((c) => !(hasNamedInjected && c.id === 'injected'))
    .sort((a, b) => {
      const aBase = isBaseAccountConnector(a) ? 0 : 1
      const bBase = isBaseAccountConnector(b) ? 0 : 1
      if (aBase !== bBase) return aBase - bBase
      return a.name.localeCompare(b.name)
    })
}

export function walletConnectorHint(connector: Connector): string {
  if (isBaseAccountConnector(connector)) {
    return 'Required for spend limits on Base'
  }
  if (connector.id === 'injected') {
    return 'Browse & book only'
  }
  return 'Browse & book only — renew needs Base Account'
}
