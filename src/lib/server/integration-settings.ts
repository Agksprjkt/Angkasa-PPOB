import 'server-only';

import { eq } from 'drizzle-orm';
import type { ListenerEnvironment } from '@/lib/listener-protocol';
import { decryptIntegrationSetting, encryptIntegrationSetting } from './integration-settings-crypto';
import { resolveIntegrationSetting } from './integration-settings-resolver';
import { getDatabase } from './db/client';
import { integrationSettings } from './db/schema';
import {
  resolveProductSyncInterval,
  type ProductSyncInterval,
} from '@/lib/digiflazz-product-sync-schedule';

const settingNames = [
  'whatsappProvider',
  'fonnteToken',
  'openwaApiUrl',
  'openwaApiKey',
  'openwaSessionId',
  'telegramBotToken',
  'telegramChatId',
  'digiflazzUsername',
  'digiflazzApiKey',
  'digiflazzMode',
  'enableRealTransactions',
  'digiflazzAutoSyncEnabled',
  'digiflazzAutoSyncInterval',
  'digiflazzAutoSyncIntervalDays',
  'digiflazzAutoSyncNextRunAt',
  'digiflazzAutoSyncLastRunAt',
  'digiflazzAutoSyncLastStatus',
  'digiflazzAutoSyncLastError',
  'digiflazzAutoSyncLastResult',
  'listenerOrigin',
  'listenerApiKey',
  'listenerEnvironment',
  'listenerQrisId',
  'listenerWebhookSecret',
  'listenerEnabled',
  'listenerAllowGuestOrders',
  'activePaymentGateway',
  'tokovoucherMemberCode',
  'tokovoucherSecret',
  'tokovoucherDefaultSignature',
  'tokovoucherMode',
  'tokovoucherEnableRealTransactions',
  'tokovoucherAutoSyncEnabled',
  'tokovoucherAutoSyncInterval',
  'tokovoucherAutoSyncIntervalDays',
  'tokovoucherAutoSyncNextRunAt',
  'tokovoucherAutoSyncLastRunAt',
  'tokovoucherAutoSyncLastStatus',
  'tokovoucherAutoSyncLastError',
  'tokovoucherAutoSyncLastResult',
  'digiflazzEnabled',
  'digiflazzWebhookSecret',
  'tokovoucherEnabled',
  'tokovoucherWebhookSecret',
  'frontendApiSecret',
  'vapidPublicKey',
  'vapidPrivateKey',
  'vapidSubject',
  // Dashboard visibility only: hides a vendor's products from the admin list
  // without touching orders or the storefront catalogue.
  'digiflazzShowProducts',
  'tokovoucherShowProducts',
  // Postpaid is a separate opt-in per vendor: paying a real bill moves real
  // money, so enabling prepaid must never enable this.
  'digiflazzPostpaidEnabled',
  'tokovoucherPostpaidEnabled',
] as const;

export type IntegrationSettingName = (typeof settingNames)[number];
export type IntegrationSettingValues = Partial<
  Record<IntegrationSettingName, string>
>;
export type IntegrationSettingSource = 'environment' | 'dashboard' | 'unset';

export type IntegrationConfig = {
  values: IntegrationSettingValues;
  sources: Record<IntegrationSettingName, IntegrationSettingSource>;
};

export const integrationSettingEnvironmentNames: Record<
  IntegrationSettingName,
  string | null
> = {
  whatsappProvider: 'WHATSAPP_PROVIDER',
  fonnteToken: 'FONNTE_TOKEN',
  openwaApiUrl: 'OPENWA_API_URL',
  openwaApiKey: 'OPENWA_API_KEY',
  openwaSessionId: 'OPENWA_SESSION_ID',
  telegramBotToken: null,
  telegramChatId: null,
  digiflazzUsername: 'DIGIFLAZZ_USERNAME',
  digiflazzApiKey: 'DIGIFLAZZ_API_KEY',
  digiflazzMode: 'DIGIFLAZZ_MODE',
  enableRealTransactions: 'ENABLE_REAL_TRANSACTIONS',
  digiflazzAutoSyncEnabled: 'DIGIFLAZZ_AUTO_SYNC_ENABLED',
  digiflazzAutoSyncInterval: 'DIGIFLAZZ_AUTO_SYNC_INTERVAL',
  digiflazzAutoSyncIntervalDays: 'DIGIFLAZZ_AUTO_SYNC_INTERVAL_DAYS',
  digiflazzAutoSyncNextRunAt: null,
  digiflazzAutoSyncLastRunAt: null,
  digiflazzAutoSyncLastStatus: null,
  digiflazzAutoSyncLastError: null,
  digiflazzAutoSyncLastResult: null,
  listenerOrigin: 'LISTENER_ORIGIN',
  listenerApiKey: 'LISTENER_API_KEY',
  listenerEnvironment: 'LISTENER_ENVIRONMENT',
  listenerQrisId: 'LISTENER_QRIS_ID',
  listenerWebhookSecret: 'LISTENER_WEBHOOK_SECRET',
  listenerEnabled: 'LISTENER_ENABLED',
  listenerAllowGuestOrders: 'LISTENER_ALLOW_GUEST_ORDERS',
  activePaymentGateway: 'ACTIVE_PAYMENT_GATEWAY',
  tokovoucherMemberCode: 'TOKOVOUCHER_MEMBER_CODE',
  tokovoucherSecret: 'TOKOVOUCHER_SECRET',
  tokovoucherDefaultSignature: 'TOKOVOUCHER_DEFAULT_SIGNATURE',
  tokovoucherMode: 'TOKOVOUCHER_MODE',
  tokovoucherEnableRealTransactions: 'TOKOVOUCHER_ENABLE_REAL_TRANSACTIONS',
  tokovoucherAutoSyncEnabled: 'TOKOVOUCHER_AUTO_SYNC_ENABLED',
  tokovoucherAutoSyncInterval: 'TOKOVOUCHER_AUTO_SYNC_INTERVAL',
  tokovoucherAutoSyncIntervalDays: 'TOKOVOUCHER_AUTO_SYNC_INTERVAL_DAYS',
  tokovoucherAutoSyncNextRunAt: null,
  tokovoucherAutoSyncLastRunAt: null,
  tokovoucherAutoSyncLastStatus: null,
  tokovoucherAutoSyncLastError: null,
  tokovoucherAutoSyncLastResult: null,
  digiflazzEnabled: 'DIGIFLAZZ_ENABLED',
  digiflazzWebhookSecret: 'DIGIFLAZZ_WEBHOOK_SECRET',
  tokovoucherEnabled: 'TOKOVOUCHER_ENABLED',
  tokovoucherWebhookSecret: 'TOKOVOUCHER_WEBHOOK_SECRET',
  frontendApiSecret: null,
  vapidPublicKey: 'VAPID_PUBLIC_KEY',
  vapidPrivateKey: 'VAPID_PRIVATE_KEY',
  vapidSubject: 'VAPID_SUBJECT',
  digiflazzShowProducts: 'DIGIFLAZZ_SHOW_PRODUCTS',
  tokovoucherShowProducts: 'TOKOVOUCHER_SHOW_PRODUCTS',
  digiflazzPostpaidEnabled: 'DIGIFLAZZ_POSTPAID_ENABLED',
  tokovoucherPostpaidEnabled: 'TOKOVOUCHER_POSTPAID_ENABLED',
};

export function isIntegrationSettingName(
  value: string,
): value is IntegrationSettingName {
  return settingNames.includes(value as IntegrationSettingName);
}

export async function getIntegrationConfig(): Promise<IntegrationConfig> {
  const rows = await getDatabase().select().from(integrationSettings);
  const stored: IntegrationSettingValues = {};
  for (const row of rows) {
    if (isIntegrationSettingName(row.name)) {
      stored[row.name] = decryptIntegrationSetting(row.name, row.encryptedValue);
    }
  }

  const values: IntegrationSettingValues = {};
  const sources = {} as Record<
    IntegrationSettingName,
    IntegrationSettingSource
  >;
  for (const name of settingNames) {
    const environmentName = integrationSettingEnvironmentNames[name];
    const resolved = resolveIntegrationSetting(
      environmentName ? process.env[environmentName] : undefined,
      stored[name],
    );
    if (resolved.value !== undefined) values[name] = resolved.value;
    sources[name] = resolved.source;
  }

  return { values, sources };
}

export async function saveIntegrationSettings(
  actorId: string | null,
  updates: IntegrationSettingValues,
  clear: IntegrationSettingName[],
) {
  const db = getDatabase();
  await db.transaction(async (tx) => {
    for (const name of clear) {
      await tx.delete(integrationSettings).where(eq(integrationSettings.name, name));
    }
    for (const [name, value] of Object.entries(updates)) {
      if (!isIntegrationSettingName(name) || value === undefined) continue;
      const encryptedValue = encryptIntegrationSetting(name, value);
      await tx
        .insert(integrationSettings)
        .values({
          name,
          encryptedValue,
          updatedBy: actorId,
        })
        .onConflictDoUpdate({
          target: integrationSettings.name,
          set: {
            encryptedValue,
            updatedBy: actorId,
            updatedAt: new Date(),
          },
        });
    }
  });
}

export function isIntegrationSettingEnvironmentOverridden(
  name: IntegrationSettingName,
) {
  const legacyIntervalName: IntegrationSettingName | null =
    name === 'digiflazzAutoSyncInterval'
      ? 'digiflazzAutoSyncIntervalDays'
      : name === 'tokovoucherAutoSyncInterval'
        ? 'tokovoucherAutoSyncIntervalDays'
        : null;
  const vapidNames: IntegrationSettingName[] = ['vapidPublicKey', 'vapidPrivateKey', 'vapidSubject'];
  if (vapidNames.includes(name)) return Boolean(process.env[integrationSettingEnvironmentNames[name]!]?.trim());
  return [name, legacyIntervalName]
    .some((settingName) => {
      if (!settingName) return false;
      const environmentName = integrationSettingEnvironmentNames[settingName];
      return Boolean(environmentName && process.env[environmentName]?.trim());
    });
}

export const internalIntegrationSettingNames = [
  'frontendApiSecret',
  'vapidPublicKey',
  'vapidPrivateKey',
  'vapidSubject',
  'digiflazzAutoSyncEnabled',
  'digiflazzAutoSyncInterval',
  'digiflazzAutoSyncIntervalDays',
  'digiflazzAutoSyncNextRunAt',
  'digiflazzAutoSyncLastRunAt',
  'digiflazzAutoSyncLastStatus',
  'digiflazzAutoSyncLastError',
  'digiflazzAutoSyncLastResult',
  'tokovoucherAutoSyncEnabled',
  'tokovoucherAutoSyncInterval',
  'tokovoucherAutoSyncIntervalDays',
  'tokovoucherAutoSyncNextRunAt',
  'tokovoucherAutoSyncLastRunAt',
  'tokovoucherAutoSyncLastStatus',
  'tokovoucherAutoSyncLastError',
  'tokovoucherAutoSyncLastResult',
] as const satisfies readonly IntegrationSettingName[];

export function isInternalIntegrationSetting(
  name: IntegrationSettingName,
): name is (typeof internalIntegrationSettingNames)[number] {
  return (internalIntegrationSettingNames as readonly string[]).includes(name);
}

export type DigiflazzAutoSyncResult = {
  total: number;
  synced: number;
  created: number;
  updated: number;
  skipped: number;
};

function resolveAutoSyncInterval(
  values: IntegrationSettingValues,
  sources: Record<IntegrationSettingName, IntegrationSettingSource>,
  currentName: 'digiflazzAutoSyncInterval' | 'tokovoucherAutoSyncInterval',
  legacyName: 'digiflazzAutoSyncIntervalDays' | 'tokovoucherAutoSyncIntervalDays',
  defaultValue: ProductSyncInterval,
  errorCode: string,
) {
  const resolved = resolveProductSyncInterval({
    currentValue: values[currentName],
    currentSource: sources[currentName],
    legacyValue: values[legacyName],
    legacySource: sources[legacyName],
    defaultValue,
  });
  if (!resolved) throw new Error(errorCode);
  return resolved;
}

export async function getDigiflazzAutoSyncConfig() {
  const { values, sources } = await getIntegrationConfig();
  const intervalConfig = resolveAutoSyncInterval(
    values,
    sources,
    'digiflazzAutoSyncInterval',
    'digiflazzAutoSyncIntervalDays',
    '1d',
    'INVALID_DIGIFLAZZ_AUTO_SYNC_INTERVAL',
  );
  let lastResult: DigiflazzAutoSyncResult | null = null;
  if (values.digiflazzAutoSyncLastResult) {
    try {
      const parsed: unknown = JSON.parse(values.digiflazzAutoSyncLastResult);
      if (
        typeof parsed === 'object' &&
        parsed !== null &&
        ['total', 'synced', 'created', 'updated', 'skipped'].every(
          (key) =>
            Number.isSafeInteger((parsed as Record<string, unknown>)[key]) &&
            Number((parsed as Record<string, unknown>)[key]) >= 0,
        )
      ) {
        lastResult = parsed as DigiflazzAutoSyncResult;
      }
    } catch {
      lastResult = null;
    }
  }
  return {
    // Default on: a daily sync is what keeps the outage switch honest, so an
    // untouched install gets it without the admin finding the toggle first.
    enabled: values.digiflazzAutoSyncEnabled !== 'false',
    interval: intervalConfig.interval,
    enabledSource: sources.digiflazzAutoSyncEnabled,
    intervalSource: intervalConfig.intervalSource,
    enabledEditable: sources.digiflazzAutoSyncEnabled !== 'environment',
    intervalEditable: intervalConfig.intervalEditable,
    nextRunAt: values.digiflazzAutoSyncNextRunAt ?? null,
    lastRunAt: values.digiflazzAutoSyncLastRunAt ?? null,
    lastStatus: values.digiflazzAutoSyncLastStatus ?? null,
    lastError: values.digiflazzAutoSyncLastError ?? null,
    lastResult,
  };
}

export async function saveDigiflazzAutoSyncState(values: {
  enabled?: boolean;
  interval?: ProductSyncInterval;
  nextRunAt?: string;
  lastRunAt?: string;
  lastStatus?: 'scheduled' | 'running' | 'success' | 'failed';
  lastError?: string;
  lastResult?: DigiflazzAutoSyncResult;
  clearLastError?: boolean;
  clearLastResult?: boolean;
  clearNextRunAt?: boolean;
}) {
  const updates: IntegrationSettingValues = {};
  const clear: IntegrationSettingName[] = [];
  if (values.enabled !== undefined) {
    updates.digiflazzAutoSyncEnabled = String(values.enabled);
  }
  if (values.interval !== undefined) {
    updates.digiflazzAutoSyncInterval = values.interval;
  }
  if (values.nextRunAt !== undefined) {
    updates.digiflazzAutoSyncNextRunAt = values.nextRunAt;
  }
  if (values.lastRunAt !== undefined) {
    updates.digiflazzAutoSyncLastRunAt = values.lastRunAt;
  }
  if (values.lastStatus !== undefined) {
    updates.digiflazzAutoSyncLastStatus = values.lastStatus;
  }
  if (values.lastError !== undefined) {
    updates.digiflazzAutoSyncLastError = values.lastError;
  }
  if (values.lastResult !== undefined) {
    updates.digiflazzAutoSyncLastResult = JSON.stringify(values.lastResult);
  }
  if (values.clearLastError) clear.push('digiflazzAutoSyncLastError');
  if (values.clearLastResult) clear.push('digiflazzAutoSyncLastResult');
  if (values.clearNextRunAt) clear.push('digiflazzAutoSyncNextRunAt');
  await saveIntegrationSettings(null, updates, clear);
}

export async function getDigiflazzConfig() {
  const { values } = await getIntegrationConfig();
  return {
    username: values.digiflazzUsername ?? '',
    apiKey: values.digiflazzApiKey ?? '',
    mode: values.digiflazzMode ?? 'sandbox',
    enableRealTransactions: values.enableRealTransactions === 'true',
    // Paying a real bill needs its own opt-in, separate from prepaid orders.
    postpaidEnabled: values.digiflazzPostpaidEnabled === 'true',
  };
}

export async function getTokoVoucherConfig() {
  const { values, sources } = await getIntegrationConfig();
  return {
    memberCode: values.tokovoucherMemberCode ?? '',
    secret: values.tokovoucherSecret ?? '',
    defaultSignature: values.tokovoucherDefaultSignature ?? '',
    mode: values.tokovoucherMode === 'production' ? 'production' as const : 'sandbox' as const,
    // A separate switch from Digiflazz so enabling one provider never silently
    // starts charging real money on the other.
    enableRealTransactions: values.tokovoucherEnableRealTransactions === 'true',
    postpaidEnabled: values.tokovoucherPostpaidEnabled === 'true',
    sources,
  };
}

// Auto-sync is off unless an admin turns it on: a new vendor must never start
// writing products into the catalogue on its own.
export async function getTokoVoucherAutoSyncConfig() {
  const { values, sources } = await getIntegrationConfig();
  const intervalConfig = resolveAutoSyncInterval(
    values,
    sources,
    'tokovoucherAutoSyncInterval',
    'tokovoucherAutoSyncIntervalDays',
    '1d',
    'INVALID_TOKOVOUCHER_AUTO_SYNC_INTERVAL',
  );
  let lastResult: DigiflazzAutoSyncResult | null = null;
  if (values.tokovoucherAutoSyncLastResult) {
    try {
      const parsed: unknown = JSON.parse(values.tokovoucherAutoSyncLastResult);
      if (
        typeof parsed === 'object' &&
        parsed !== null &&
        ['total', 'synced', 'created', 'updated', 'skipped'].every(
          (key) =>
            Number.isSafeInteger((parsed as Record<string, unknown>)[key]) &&
            Number((parsed as Record<string, unknown>)[key]) >= 0,
        )
      ) {
        lastResult = parsed as DigiflazzAutoSyncResult;
      }
    } catch {
      lastResult = null;
    }
  }
  return {
    enabled: values.tokovoucherAutoSyncEnabled === 'true',
    interval: intervalConfig.interval,
    enabledSource: sources.tokovoucherAutoSyncEnabled,
    intervalSource: intervalConfig.intervalSource,
    enabledEditable: sources.tokovoucherAutoSyncEnabled !== 'environment',
    intervalEditable: intervalConfig.intervalEditable,
    nextRunAt: values.tokovoucherAutoSyncNextRunAt ?? null,
    lastRunAt: values.tokovoucherAutoSyncLastRunAt ?? null,
    lastStatus: values.tokovoucherAutoSyncLastStatus ?? null,
    lastError: values.tokovoucherAutoSyncLastError ?? null,
    lastResult,
  };
}

export async function saveTokoVoucherAutoSyncState(values: {
  enabled?: boolean;
  interval?: ProductSyncInterval;
  nextRunAt?: string;
  lastRunAt?: string;
  lastStatus?: 'scheduled' | 'running' | 'success' | 'failed';
  lastError?: string;
  lastResult?: DigiflazzAutoSyncResult;
  clearLastError?: boolean;
  clearLastResult?: boolean;
  clearNextRunAt?: boolean;
}) {
  const updates: IntegrationSettingValues = {};
  const clear: IntegrationSettingName[] = [];
  if (values.enabled !== undefined) {
    updates.tokovoucherAutoSyncEnabled = String(values.enabled);
  }
  if (values.interval !== undefined) {
    updates.tokovoucherAutoSyncInterval = values.interval;
  }
  if (values.nextRunAt !== undefined) {
    updates.tokovoucherAutoSyncNextRunAt = values.nextRunAt;
  }
  if (values.lastRunAt !== undefined) {
    updates.tokovoucherAutoSyncLastRunAt = values.lastRunAt;
  }
  if (values.lastStatus !== undefined) {
    updates.tokovoucherAutoSyncLastStatus = values.lastStatus;
  }
  if (values.lastError !== undefined) {
    updates.tokovoucherAutoSyncLastError = values.lastError;
  }
  if (values.lastResult !== undefined) {
    updates.tokovoucherAutoSyncLastResult = JSON.stringify(values.lastResult);
  }
  if (values.clearLastError) clear.push('tokovoucherAutoSyncLastError');
  if (values.clearLastResult) clear.push('tokovoucherAutoSyncLastResult');
  if (values.clearNextRunAt) clear.push('tokovoucherAutoSyncNextRunAt');
  await saveIntegrationSettings(null, updates, clear);
}

// The switches and webhook secrets are read together because both the order path
// and the webhook routes need them.
export async function getVendorRuntimeConfig() {
  const { values, sources } = await getIntegrationConfig();
  return {
    digiflazzEnabled: values.digiflazzEnabled !== 'false',
    tokovoucherEnabled: values.tokovoucherEnabled === 'true',
    digiflazzShowProducts: values.digiflazzShowProducts !== 'false',
    tokovoucherShowProducts: values.tokovoucherShowProducts !== 'false',
    digiflazzWebhookSecret: values.digiflazzWebhookSecret ?? '',
    tokovoucherWebhookSecret: values.tokovoucherWebhookSecret ?? '',
    digiflazzEnabledSource: sources.digiflazzEnabled,
    tokovoucherEnabledSource: sources.tokovoucherEnabled,
    digiflazzWebhookSecretSource: sources.digiflazzWebhookSecret,
    tokovoucherWebhookSecretSource: sources.tokovoucherWebhookSecret,
  };
}

export async function getWhatsAppConfig() {
  const { values } = await getIntegrationConfig();
  return {
    provider: values.whatsappProvider,
    fonnteToken: values.fonnteToken,
    openwaApiUrl: values.openwaApiUrl,
    openwaApiKey: values.openwaApiKey,
    openwaSessionId: values.openwaSessionId,
  };
}

export async function getTelegramConfig() {
  const { values } = await getIntegrationConfig();
  return {
    botToken: values.telegramBotToken,
    chatId: values.telegramChatId,
  };
}

export type ListenerConfig = Awaited<ReturnType<typeof getListenerConfig>>;

export async function getListenerConfig(expectedEnvironment?: ListenerEnvironment) {
  const { values } = await getIntegrationConfig();
  const environment = values.listenerEnvironment ?? 'sandbox';
  if ((environment !== 'sandbox' && environment !== 'production') || (expectedEnvironment && environment !== expectedEnvironment)) {
    throw new Error('LISTENER_ENVIRONMENT_MISMATCH');
  }
  return {
    origin: values.listenerOrigin ?? '',
    apiKey: values.listenerApiKey ?? '',
    environment: environment as ListenerEnvironment,
    qrisId: values.listenerQrisId ?? '',
    webhookSecret: values.listenerWebhookSecret ?? '',
    enabled: values.listenerEnabled === 'true',
    allowGuestOrders: values.listenerAllowGuestOrders === 'true',
  };
}

export async function getActivePaymentGateway() {
  const { values } = await getIntegrationConfig();
  const gateway = values.activePaymentGateway?.toLowerCase();
  if (!gateway || gateway === 'none') return 'none' as const;
  if (gateway === 'listener') return gateway;
  throw new Error('ACTIVE_PAYMENT_GATEWAY_INVALID');
}

export { settingNames as integrationSettingNames };
