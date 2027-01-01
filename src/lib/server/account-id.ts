export function formatAccountId(value: unknown): string {
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < 1) {
    throw new Error('Account ID counter is missing or invalid');
  }
  return `AP${String(number).padStart(3, '0')}`;
}
