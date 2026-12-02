// Pure helpers for the dashboard "generate secret" action, kept import-free so
// the API route and the tests share one definition.
export const generatedSecretBytes = 32;

export const secretTargets = [
  'digiflazzWebhookSecret',
  'tokovoucherWebhookSecret',
  'qrislyWebhookSecret',
  'frontendApiSecret',
  'betterAuthSecret',
] as const;

export type SecretTarget = (typeof secretTargets)[number];

// Targets stored in the settings table: generating them takes effect at once.
// The auth secret lives in the environment, so it is never stored here.
export const storedSecretTargets: readonly SecretTarget[] = [
  'digiflazzWebhookSecret',
  'tokovoucherWebhookSecret',
  'qrislyWebhookSecret',
  'frontendApiSecret',
];

export function isSecretTarget(value: unknown): value is SecretTarget {
  return typeof value === 'string' && (secretTargets as readonly string[]).includes(value);
}

// Only the auth secret is read from the environment, so it can be shown for the
// admin to paste into .env but never written by the dashboard.
export function isStoredSecretTarget(target: SecretTarget) {
  return storedSecretTargets.includes(target);
}

export function generateSecret(random: (size: number) => Uint8Array): string {
  return Buffer.from(random(generatedSecretBytes)).toString('base64url');
}

export function isStrongSecret(value: string) {
  return value.length >= 32;
}

// The Digiflazz member panel rejects a webhook secret longer than this; the value
// is stored here, so it is validated before it can never be activated.
export const digiflazzWebhookSecretMaxLength = 100;

export type WebhookSecretProblem = 'TOO_SHORT' | 'TOO_LONG' | null;

export function webhookSecretProblem(
  name: 'digiflazzWebhookSecret' | 'tokovoucherWebhookSecret',
  value: string,
): WebhookSecretProblem {
  if (value.length < 16) return 'TOO_SHORT';
  if (name === 'digiflazzWebhookSecret' && value.length > digiflazzWebhookSecretMaxLength) {
    return 'TOO_LONG';
  }
  return null;
}
