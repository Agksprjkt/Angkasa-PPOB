// Pure rules for ending a pending order the vendor never gave a definite answer
// for. Kept free of database imports so every branch can be tested.

/** Age before an order may be swept. Combined with the attempt count on purpose:
 * a slow but healthy game order still gets processed by the vendor, and sweeping
 * it on age alone would refund the customer while the goods are still delivered. */
export const stuckOrderAgeMs = 30 * 60_000;

/** Reconciliation calls that ended without a definite vendor answer. */
export const stuckOrderAttemptLimit = 5;

export type StuckOrderAction =
  | 'wait'
  | 'refund-balance'
  | 'credit-balance'
  | 'manual-review';

export function decideStuckOrderAction(input: {
  paymentMethod: string;
  hasOwner: boolean;
  ageMs: number;
  attempts: number;
}): StuckOrderAction {
  if (input.attempts < stuckOrderAttemptLimit) return 'wait';
  if (input.ageMs < stuckOrderAgeMs) return 'wait';

  // A wallet order already debited the balance, so the refund is the same
  // amount back. An automatic payment was made at the gateway, so a registered
  // customer is credited to their balance instead of waiting for a manual transfer.
  if (input.paymentMethod === 'balance') {
    return input.hasOwner ? 'refund-balance' : 'manual-review';
  }
  if (input.hasOwner) return 'credit-balance';
  // No account to credit: the money came from a guest and needs a human.
  return 'manual-review';
}

export function describeStuckOrderOutcome(action: StuckOrderAction) {
  switch (action) {
    case 'refund-balance':
      return { code: 'STUCK_TIMEOUT', note: 'Saldo dikembalikan otomatis.' };
    case 'credit-balance':
      return { code: 'STUCK_TIMEOUT', note: 'Pembayaran dikreditkan ke saldo akun.' };
    case 'manual-review':
      return { code: 'STUCK_TIMEOUT', note: 'Perlu refund manual oleh admin.' };
    default:
      return { code: 'PENDING', note: 'Masih menunggu penyedia.' };
  }
}
