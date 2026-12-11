import type { SpendLockReason } from './spendLockReason'

export type SpendPrimaryAction = {
  label: string
  loadingLabel: string
  /** Toast / status title after a successful grant. */
  successTitle: string
}

/**
 * Button copy for the spend grant action.
 * Live updates revoke the current grant, then authorize a replacement.
 */
export function spendPrimaryAction(input: {
  closed: boolean
  hasOnChainGrant: boolean
  spend: SpendLockReason
}): SpendPrimaryAction {
  if (input.closed) {
    return {
      label: 'Reopen plan',
      loadingLabel: 'Confirm in wallet…',
      successTitle: 'Plan reopened',
    }
  }
  if (!input.hasOnChainGrant) {
    return {
      label: 'Activate spend',
      loadingLabel: 'Confirm in wallet…',
      successTitle: 'Spend activated',
    }
  }
  if (input.spend.locked) {
    return {
      label: 'Renew spend',
      loadingLabel: 'Replace in wallet…',
      successTitle: 'Spend renewed',
    }
  }
  return {
    label: 'Update spend',
    loadingLabel: 'Replace in wallet…',
    successTitle: 'Spend updated',
  }
}
