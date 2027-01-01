import 'server-only';

import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import type { ListenerEnvironment } from '@/lib/listener-protocol';
import { decryptIntegrationSetting, encryptIntegrationSetting } from './integration-settings-crypto';
import { resolveIntegrationSetting } from './integration-settings-resolver';
import { getDatabase } from './db/client';
import { integrationSettings, telegramRuntime } from './db/schema';
import {
  resolveProductSyncInterval,
  type ProductSyncInterval,
} from '@/lib/digiflazz-product-sync-schedule';

const settingNames = [
  'whatsappRevision',
  'whatsappProvider',
  'whatsappBackupProvider',
  'fonnteToken',
  'openwaApiUrl',
  'openwaApiKey',
  'openwaSessionId',
  'gowaBaseUrl',
  'gowaUsername',
  'gowaPassword',
  'gowaDeviceApiKey',
  'gowaDeviceId',
  'telegramBotToken',
  'telegramChatId',
  'telegramCommandsEnabled',
  'telegramAdminMappings',
  'telegramSuccessEnabled',
  'telegramSuccessChatId',
  'telegramSuccessMessageThreadId',
  'telegramWebhookSecret',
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
  'digiflazzEnabled',
  'digiflazzWebhookSecret',
  'frontendApiSecret',
  'vapidPublicKey',
  'vapidPrivateKey',
  'vapidSubject',
  'digiflazzShowProducts',
  'digiflazzPostpaidEnabled',
  'digiflazzPostpaidSyncState',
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
  whatsappRevision: null,
  whatsappProvider: 'WHATSAPP_PROVIDER',
  whatsappBackupProvider: null,
  fonnteToken: 'FONNTE_TOKEN',
  openwaApiUrl: 'OPENWA_API_URL',
  openwaApiKey: 'OPENWA_API_KEY',
  openwaSessionId: 'OPENWA_SESSION_ID',
  gowaBaseUrl: 'GOWA_BASE_URL',
  gowaUsername: 'GOWA_USERNAME',
  gowaPassword: 'GOWA_PASSWORD',
  gowaDeviceApiKey: 'GOWA_DEVICE_API_KEY',
  gowaDeviceId: 'GOWA_DEVICE_ID',
  telegramBotToken: null,
  telegramChatId: null,
  telegramCommandsEnabled: null,
  telegramAdminMappings: null,
  telegramSuccessEnabled: null,
  telegramSuccessChatId: null,
  telegramSuccessMessageThreadId: null,
  telegramWebhookSecret: null,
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
  digiflazzEnabled: 'DIGIFLAZZ_ENABLED',
  digiflazzWebhookSecret: 'DIGIFLAZZ_WEBHOOK_SECRET',
  frontendApiSecret: null,
  vapidPublicKey: 'VAPID_PUBLIC_KEY',
  vapidPrivateKey: 'VAPID_PRIVATE_KEY',
  vapidSubject: 'VAPID_SUBJECT',
  digiflazzShowProducts: 'DIGIFLAZZ_SHOW_PRODUCTS',
  digiflazzPostpaidEnabled: 'DIGIFLAZZ_POSTPAID_ENABLED',
  digiflazzPostpaidSyncState: null,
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
  if ([...Object.keys(updates), ...clear].some((name) => /^(whatsapp|fonnte|openwa|gowa)/.test(name))) {
    updates = { ...updates, whatsappRevision: randomUUID() };
  }
  const db = getDatabase();
  await db.transaction(async (tx) => {
    if (
      'telegramSuccessEnabled' in updates ||
      'telegramSuccessChatId' in updates ||
      clear.some((name) => name === 'telegramSuccessEnabled' || name === 'telegramSuccessChatId')
    ) {
      const rows = await tx.select().from(integrationSettings);
      const value = (name: IntegrationSettingName) => { const row = rows.find((entry) => entry.name === name); return row ? decryptIntegrationSetting(name, row.encryptedValue) : undefined; };
      const current = { successEnabled: value('telegramSuccessEnabled') === 'true', successChatId: value('telegramSuccessChatId') };
      const enabled = clear.includes('telegramSuccessEnabled') ? false : updates.telegramSuccessEnabled === undefined ? current.successEnabled : updates.telegramSuccessEnabled === 'true';
      const channelId = clear.includes('telegramSuccessChatId') ? '' : updates.telegramSuccessChatId ?? current.successChatId;
      await tx.delete(telegramRuntime).where(eq(telegramRuntime.id, 'success'));
      if (enabled && channelId) await tx.insert(telegramRuntime).values({ id: 'success', channelId });
    }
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
    name === 'digiflazzAutoSyncInterval' ? 'digiflazzAutoSyncIntervalDays' : null;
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
  'whatsappRevision',
  'digiflazzPostpaidSyncState',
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
) {
  const resolved = resolveProductSyncInterval({
    currentValue: values.digiflazzAutoSyncInterval,
    currentSource: sources.digiflazzAutoSyncInterval,
    legacyValue: values.digiflazzAutoSyncIntervalDays,
    legacySource: sources.digiflazzAutoSyncIntervalDays,
    defaultValue: '1d',
  });
  if (!resolved) throw new Error('INVALID_DIGIFLAZZ_AUTO_SYNC_INTERVAL');
  return resolved;
}

export type DigiflazzPostpaidSyncState = {
  nextRunAt: string | null;
  lastRunAt?: string;
  lastStatus?: 'success' | 'failed';
  lastError?: string;
  lastResult?: DigiflazzAutoSyncResult;
};

export async function saveDigiflazzPostpaidSyncState(state: DigiflazzPostpaidSyncState) {
  await saveIntegrationSettings(null, { digiflazzPostpaidSyncState: JSON.stringify(state) }, []);
}

export async function getDigiflazzAutoSyncConfig() {
  const { values, sources } = await getIntegrationConfig();
  const intervalConfig = resolveAutoSyncInterval(values, sources);
  let postpaid: DigiflazzPostpaidSyncState = { nextRunAt: null };
  if (values.digiflazzPostpaidSyncState) {
    const parsed = JSON.parse(values.digiflazzPostpaidSyncState) as DigiflazzPostpaidSyncState;
    if (!parsed || (parsed.nextRunAt !== null &&
      (typeof parsed.nextRunAt !== 'string' || !Number.isFinite(Date.parse(parsed.nextRunAt))))) {
      throw new Error('INVALID_DIGIFLAZZ_POSTPAID_SYNC_STATE');
    }
    postpaid = parsed;
  }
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
    postpaid,
  };
}

export async function saveDigiflazzAutoSyncState(values: {
  enabled?: boolean;
  postpaid?: DigiflazzPostpaidSyncState;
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
  if (values.postpaid) updates.digiflazzPostpaidSyncState = JSON.stringify(values.postpaid);
  if (values.enabled === false) clear.push('digiflazzPostpaidSyncState');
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

export async function getVendorRuntimeConfig() {
  const { values } = await getIntegrationConfig();
  return {
    digiflazzEnabled: values.digiflazzEnabled !== 'false',
    digiflazzShowProducts: values.digiflazzShowProducts !== 'false',
    digiflazzWebhookSecret: values.digiflazzWebhookSecret ?? '',
  };
}
export async function getWhatsAppConfig() {
  const { values } = await getIntegrationConfig();
  return {
    revision: values.whatsappRevision,
    provider: values.whatsappProvider,
    backupProvider: values.whatsappBackupProvider,
    fonnteToken: values.fonnteToken,
    openwaApiUrl: values.openwaApiUrl,
    openwaApiKey: values.openwaApiKey,
    openwaSessionId: values.openwaSessionId,
    gowaBaseUrl: values.gowaBaseUrl,
    gowaUsername: values.gowaUsername,
    gowaPassword: values.gowaPassword,
    gowaDeviceApiKey: values.gowaDeviceApiKey,
    gowaDeviceId: values.gowaDeviceId,
  };
}

export async function getTelegramConfig() {
  const { values } = await getIntegrationConfig();
  return {
    botToken: values.telegramBotToken,
    chatId: values.telegramChatId,
    commandsEnabled: values.telegramCommandsEnabled === 'true',
    adminMappings: values.telegramAdminMappings ?? '{}',
    successEnabled: values.telegramSuccessEnabled === 'true',
    successChatId: values.telegramSuccessChatId,
    successMessageThreadId: values.telegramSuccessMessageThreadId,
    webhookSecret: values.telegramWebhookSecret,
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


