export const QRIS_ORDER_MAX_AMOUNT = 200_000;
export const QRIS_DEPOSIT_MAX_AMOUNT = 500_000;
export const UNIQUE_CODE_MIN = 1;
export const UNIQUE_CODE_MAX = 999;

export function exceedsQrisOrderLimit(amount: number) {
  return amount > QRIS_ORDER_MAX_AMOUNT;
}

export function exceedsQrisDepositLimit(amount: number) {
  return amount > QRIS_DEPOSIT_MAX_AMOUNT;
}
