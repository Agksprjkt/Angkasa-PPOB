const minDepositAmount = 1_000;
const maxDepositAmount = 100_000_000;

export function isValidDepositAmount(value: unknown): value is number {
  return typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value >= minDepositAmount &&
    value <= maxDepositAmount;
}

export function parseDepositAmount(value: unknown): number | null {
  const amount = typeof value === 'string' && value.trim() ? Number(value) : value;
  return isValidDepositAmount(amount) ? amount : null;
}

export function matchesListenerDepositPayment(
  deposit: {
    providerReference: string | null;
    listenerMethod: 'qris' | 'account' | null;
    listenerEnvironment: 'sandbox' | 'production' | null;
    paymentMethodId: string | null;
    amount: number;
    payableAmount: number | null;
  },
  payment: {
    invoiceId: string;
    method: 'qris' | 'account';
    environment: 'sandbox' | 'production';
    baseAmount: number;
    amount: number;
    uniqueCode: number;
    account: { id: string } | null;
  },
) {
  return payment.invoiceId === deposit.providerReference &&
    payment.method === deposit.listenerMethod &&
    payment.environment === deposit.listenerEnvironment &&
    payment.baseAmount === deposit.amount &&
    Number.isSafeInteger(payment.amount) && Number.isInteger(payment.uniqueCode) &&
    payment.amount - payment.baseAmount === payment.uniqueCode &&
    (deposit.payableAmount === null || payment.amount === deposit.payableAmount) &&
    (payment.method !== 'account' || deposit.paymentMethodId === null || payment.account?.id === deposit.paymentMethodId);
}
