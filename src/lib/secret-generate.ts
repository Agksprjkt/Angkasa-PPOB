// Pure helpers for the dashboard "generate secret" action, kept import-free so
// the API route and the tests share one definition.
export const generatedSecretBytes = 32;

export const secretTargets = [
  'digiflazzWebhookSecret',
  'tokovoucherWebhookSecret',
  'listenerWebhookSecret',
  'frontendApiSecret',
  'betterAuthSecret',
] as const;

export type SecretTarget = (typeof secretTargets)[number];

// Targets stored in the settings table: generating them takes effect at once.
// The auth secret lives in the environment, so it is never stored here.
export const storedSecretTargets: readonly SecretTarget[] = [
  'digiflazzWebhookSecret',
  'tokovoucherWebhookSecret',
  'listenerWebhookSecret',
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

// The Digiflazz member panel silently rejects the `-` and `_` of base64url and
// reports it as "secret maksimal 100 karakter", which is why a 43-character
// value could never be saved. Webhook secrets are plain hex: 64 alphanumeric
// characters, still well under the panel's 100-character limit.
export function generateWebhookSecret(random: (size: number) => Uint8Array): string {
  return Buffer.from(random(generatedSecretBytes)).toString('hex');
}

export function isWebhookSecretTarget(value: string) {
  return value.endsWith('WebhookSecret');
}

export function generateSecretFor(
  target: SecretTarget,
  random: (size: number) => Uint8Array,
): string {
  return isWebhookSecretTarget(target)
    ? generateWebhookSecret(random)
    : generateSecret(random);
}

export function isStrongSecret(value: string) {
  return value.length >= 32;
}

// The Digiflazz member panel rejects a webhook secret longer than this; the value
// is stored here, so it is validated before it can never be activated.
export const digiflazzWebhookSecretMaxLength = 100;

// Only these characters survive the member panel. A base64url value contains `-`
// and `_`, and the panel answers with a length error that hides the real reason.
const webhookSecretCharset = /^[A-Za-z0-9]+$/;

export type WebhookSecretProblem =
  | 'TOO_SHORT'
  | 'TOO_LONG'
  | 'INVALID_CHARACTERS'
  | null;

export function webhookSecretProblem(
  name: 'digiflazzWebhookSecret' | 'tokovoucherWebhookSecret',
  value: string,
): WebhookSecretProblem {
  if (value.length < 16) return 'TOO_SHORT';
  if (!webhookSecretCharset.test(value)) return 'INVALID_CHARACTERS';
  if (name === 'digiflazzWebhookSecret' && value.length > digiflazzWebhookSecretMaxLength) {
    return 'TOO_LONG';
  }
  return null;
}
