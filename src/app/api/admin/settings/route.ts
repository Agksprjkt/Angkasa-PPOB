import { parseTelegramMappings } from '@/lib/telegram-operations';
import { getDatabase } from '@/lib/server/db/client';
import { users } from '@/lib/server/db/schema';
import { eq } from 'drizzle-orm';
import { NextRequest, NextResponse } from 'next/server';
import { getAuth } from '@/lib/server/auth';
import { getAuthSettings } from '@/lib/server/system-config';
import {
  getIntegrationConfig,
  getDigiflazzAutoSyncConfig,
  integrationSettingNames,
  isIntegrationSettingEnvironmentOverridden,
  isInternalIntegrationSetting,
  isIntegrationSettingName,
  saveIntegrationSettings,
  type IntegrationSettingName,
  type IntegrationSettingValues,
} from '@/lib/server/integration-settings';
import { isListenerApiKey, parseListenerOrigin } from '@/lib/listener-protocol';
import { LISTENER_WEBHOOK_PATH } from '@/lib/listener-webhook';
import { isWhatsAppProvider, validateWhatsAppProvider, requiredWhatsAppValue, whatsAppBaseUrl } from '@/lib/server/whatsapp-config';
import { getWhatsAppFailoverStatus } from '@/lib/server/whatsapp-failover';

export const runtime = 'nodejs';

// Webhook URLs are shown to the admin to paste into the vendor panel. They are
// built from the configured public origin, not from the request, so the value is
// correct even when the dashboard is opened over localhost.
function resolveWebhookBaseUrl() {
  const configured = getAuthSettings().baseUrl.trim();
  try {
    return new URL(configured ?? 'http://localhost:3000').origin;
  } catch {
    return 'http://localhost:3000';
  }
}

// A loopback origin is unreachable from the vendor's servers, so the panel must
// say so instead of handing out a URL that will never deliver a callback.
function isPublicWebhookBase(origin: string) {
  try {
    const host = new URL(origin).hostname;
    return host !== 'localhost' && host !== '127.0.0.1' && host !== '::1' && host !== '0.0.0.0';
  } catch {
    return false;
  }
}

function snapshotResponse(
  config: Awaited<ReturnType<typeof getIntegrationConfig>>,
  autoSync: Awaited<ReturnType<typeof getDigiflazzAutoSyncConfig>>,
  webhookBaseUrl: string,
) {
  const { values, sources } = config;
  const status = (name: IntegrationSettingName) => ({
    configured: Boolean(values[name]),
    source: sources[name],
    editable: sources[name] !== 'environment',
  });
  return {
    whatsapp: {
      provider: values.whatsappProvider ?? '', providerSource: sources.whatsappProvider,
      backupProvider: values.whatsappBackupProvider ?? '', backupProviderSource: sources.whatsappBackupProvider,
      failoverActive: false,
      providerEditable: sources.whatsappProvider !== 'environment', fonnteToken: status('fonnteToken'),
      openwaApiUrl: values.openwaApiUrl ?? '', openwaApiUrlSource: sources.openwaApiUrl,
      openwaApiUrlEditable: sources.openwaApiUrl !== 'environment', openwaApiKey: status('openwaApiKey'),
      openwaSessionId: values.openwaSessionId ?? '', openwaSessionIdSource: sources.openwaSessionId,
      openwaSessionIdEditable: sources.openwaSessionId !== 'environment',
      gowaBaseUrl: values.gowaBaseUrl ?? '', gowaBaseUrlSource: sources.gowaBaseUrl,
      gowaBaseUrlEditable: sources.gowaBaseUrl !== 'environment', gowaUsername: values.gowaUsername ?? '',
      gowaUsernameSource: sources.gowaUsername, gowaUsernameEditable: sources.gowaUsername !== 'environment',
      gowaPassword: status('gowaPassword'), gowaDeviceApiKey: status('gowaDeviceApiKey'), gowaDeviceId: values.gowaDeviceId ?? '',
      gowaDeviceIdSource: sources.gowaDeviceId, gowaDeviceIdEditable: sources.gowaDeviceId !== 'environment',
    },
    telegram: { commandsEnabled: values.telegramCommandsEnabled === 'true', adminMappings: values.telegramAdminMappings ?? '{}', successEnabled: values.telegramSuccessEnabled === 'true', successChatId: values.telegramSuccessChatId ?? '', successMessageThreadId: values.telegramSuccessMessageThreadId ?? '', webhookSecret: status('telegramWebhookSecret'), botToken: status('telegramBotToken'), chatId: values.telegramChatId ?? '', chatIdSource: sources.telegramChatId, chatIdEditable: sources.telegramChatId !== 'environment' },
    digiflazz: {
      username: values.digiflazzUsername ?? '', usernameSource: sources.digiflazzUsername,
      usernameEditable: sources.digiflazzUsername !== 'environment', apiKey: status('digiflazzApiKey'),
      mode: values.digiflazzMode ?? 'sandbox', modeSource: sources.digiflazzMode,
      modeEditable: sources.digiflazzMode !== 'environment', enableRealTransactions: values.enableRealTransactions === 'true',
      enableRealTransactionsSource: sources.enableRealTransactions, enableRealTransactionsEditable: sources.enableRealTransactions !== 'environment',
      enabled: values.digiflazzEnabled !== 'false', enabledSource: sources.digiflazzEnabled, enabledEditable: sources.digiflazzEnabled !== 'environment',
      showProducts: values.digiflazzShowProducts !== 'false', showProductsSource: sources.digiflazzShowProducts, showProductsEditable: sources.digiflazzShowProducts !== 'environment',
      postpaidEnabled: values.digiflazzPostpaidEnabled === 'true', postpaidEnabledSource: sources.digiflazzPostpaidEnabled, postpaidEnabledEditable: sources.digiflazzPostpaidEnabled !== 'environment',
      webhookSecret: status('digiflazzWebhookSecret'), webhookUrl: `${webhookBaseUrl}/api/digiflazz/webhook`,
      webhookUrlReachable: isPublicWebhookBase(webhookBaseUrl), autoSync,
    },
    listener: {
      origin: values.listenerOrigin ?? '', originStatus: status('listenerOrigin'), apiKey: status('listenerApiKey'),
      environment: values.listenerEnvironment ?? 'sandbox', environmentStatus: status('listenerEnvironment'),
      qrisId: values.listenerQrisId ?? '', qrisIdStatus: status('listenerQrisId'), enabled: values.listenerEnabled === 'true',
      enabledStatus: status('listenerEnabled'), allowGuestOrders: values.listenerAllowGuestOrders === 'true',
      allowGuestOrdersStatus: status('listenerAllowGuestOrders'), webhookSecret: status('listenerWebhookSecret'),
      webhookUrl: `${webhookBaseUrl}${LISTENER_WEBHOOK_PATH}`,
      webhookUrlReachable: isPublicWebhookBase(webhookBaseUrl) && webhookBaseUrl.startsWith('https://'),
      activePaymentGateway: values.activePaymentGateway ?? 'none', activePaymentGatewaySource: sources.activePaymentGateway,
      activePaymentGatewayEditable: sources.activePaymentGateway !== 'environment',
    },
  };
}
export async function GET(request: NextRequest) {
  const session = await getAuth().api.getSession({ headers: request.headers });
  if (session?.user.role !== 'admin') {
    return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
  }

  try {
    const [config, autoSync] = await Promise.all([
      getIntegrationConfig(),
      getDigiflazzAutoSyncConfig(),
    ]);
    const snapshot = snapshotResponse(config, autoSync, resolveWebhookBaseUrl());
    const primary = snapshot.whatsapp.provider;
    if (['fonnte', 'openwa', 'gowa'].includes(primary)) {
      const backup = ['fonnte', 'openwa', 'gowa'].includes(snapshot.whatsapp.backupProvider)
        ? snapshot.whatsapp.backupProvider as 'fonnte' | 'openwa' | 'gowa' : null;
      const state = await getWhatsAppFailoverStatus(primary as 'fonnte' | 'openwa' | 'gowa', backup);
      snapshot.whatsapp.failoverActive = state.failoverActive;
    }
    return NextResponse.json(snapshot);
  } catch (error) {
    console.error(
      '[ADMIN_INTEGRATION_SETTINGS_GET_FAILED]',
      error instanceof Error ? error.message : 'Unknown settings error',
    );
    return NextResponse.json(
      { error: 'INTEGRATION_SETTINGS_UNAVAILABLE' },
      { status: 503 },
    );
  }
}

export async function PUT(request: NextRequest) {
  const session = await getAuth().api.getSession({ headers: request.headers });
  if (session?.user.role !== 'admin') {
    return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
  }

  const contentLength = Number(request.headers.get('content-length') ?? 0);
  if (contentLength > 16_384) {
    return NextResponse.json({ error: 'REQUEST_TOO_LARGE' }, { status: 413 });
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: 'INVALID_JSON' }, { status: 400 });
  }
  if (
    typeof payload !== 'object' ||
    payload === null ||
    Array.isArray(payload) ||
    Object.keys(payload).some((key) => key !== 'values' && key !== 'clear') ||
    !('values' in payload) ||
    typeof payload.values !== 'object' ||
    payload.values === null ||
    Array.isArray(payload.values) ||
    ('clear' in payload &&
      (!Array.isArray(payload.clear) ||
        payload.clear.some((item) => typeof item !== 'string')))
  ) {
    return NextResponse.json({ error: 'INVALID_SETTINGS_BODY' }, { status: 400 });
  }

  const inputValues = payload.values as Record<string, unknown>;
  const clearInput = 'clear' in payload ? payload.clear as string[] : [];
  const allowedFields = new Set(integrationSettingNames);
  if (
    Object.keys(inputValues).some((name) =>
      !allowedFields.has(name as IntegrationSettingName) ||
      isInternalIntegrationSetting(name as IntegrationSettingName),
    ) ||
    clearInput.some((name) =>
      !isIntegrationSettingName(name) ||
      isInternalIntegrationSetting(name),
    )
  ) {
    return NextResponse.json({ error: 'UNKNOWN_SETTING' }, { status: 400 });
  }

  const updates: IntegrationSettingValues = {};
  for (const [rawName, rawValue] of Object.entries(inputValues)) {
    if (typeof rawValue !== 'string' || rawValue.length > 4096) {
      return NextResponse.json({ error: 'INVALID_SETTING_VALUE' }, { status: 400 });
    }
    const name = rawName as IntegrationSettingName;
    const value = rawValue.trim();
    if (!value) {
      if (['whatsappProvider', 'whatsappBackupProvider'].includes(name)) clearInput.push(name);
      if (name === 'telegramSuccessMessageThreadId') updates[name] = '';
      continue;
    }
    if (/^(fonnte|openwa|gowa)/.test(name)) {
      try {
        requiredWhatsAppValue(name, rawValue);
        if (name === 'openwaApiUrl' || name === 'gowaBaseUrl') whatsAppBaseUrl(name, value);
        if (name === 'gowaUsername' && value.includes(':')) throw new Error();
      } catch { return NextResponse.json({ error: 'INVALID_WHATSAPP_CONFIGURATION' }, { status: 400 }); }
    }

    if (isIntegrationSettingEnvironmentOverridden(name)) {
      return NextResponse.json(
        { error: 'SETTING_OVERRIDDEN_BY_ENVIRONMENT', setting: name },
        { status: 409 },
      );
    }

    if (['whatsappProvider', 'whatsappBackupProvider'].includes(name) && value && !['fonnte', 'openwa', 'gowa'].includes(value)) {
      return NextResponse.json({ error: 'INVALID_WHATSAPP_PROVIDER' }, { status: 400 });
    }
    if (name === 'digiflazzMode' && value !== 'sandbox' && value !== 'production') {
      return NextResponse.json({ error: 'INVALID_DIGIFLAZZ_MODE' }, { status: 400 });
    }
    if (
      name === 'enableRealTransactions' &&
      value !== 'true' &&
      value !== 'false'
    ) {
      return NextResponse.json({ error: 'INVALID_TRANSACTION_FLAG' }, { status: 400 });
    }
    if (
      name === 'digiflazzAutoSyncIntervalDays' &&
      !['7', '14', '30'].includes(value)
    ) {
      return NextResponse.json({ error: 'INVALID_AUTO_SYNC_INTERVAL' }, { status: 400 });
    }
    if (name === 'listenerOrigin' && value && !parseListenerOrigin(value)) {
      return NextResponse.json({ error: 'INVALID_LISTENER_ORIGIN' }, { status: 400 });
    }
    if (name === 'listenerApiKey' && value && !/^qpk_(sandbox|live)_[a-f0-9]{64}$/.test(value)) {
      return NextResponse.json({ error: 'INVALID_LISTENER_API_KEY' }, { status: 400 });
    }
    if (name === 'listenerQrisId' && value && !/^\d{4}$/.test(value)) {
      return NextResponse.json({ error: 'INVALID_LISTENER_QRIS_ID' }, { status: 400 });
    }
    if (name === 'listenerWebhookSecret' && Buffer.byteLength(value, 'utf8') < 32) {
      return NextResponse.json({ error: 'LISTENER_WEBHOOK_SECRET_TOO_SHORT' }, { status: 400 });
    }
    if (name === 'listenerEnvironment' && value !== 'sandbox' && value !== 'production') {
      return NextResponse.json({ error: 'INVALID_LISTENER_ENVIRONMENT' }, { status: 400 });
    }
    if (
      ['listenerEnabled', 'listenerAllowGuestOrders'].includes(name) &&
      value !== 'true' && value !== 'false'
    ) {
      return NextResponse.json({ error: 'INVALID_LISTENER_SETTING' }, { status: 400 });
    }
    if (
      name === 'activePaymentGateway' &&
      !['none', 'listener'].includes(value)
    ) {
      return NextResponse.json(
        { error: 'PAYMENT_GATEWAY_NOT_IMPLEMENTED' },
        { status: 400 },
      );
    }
    if (name === 'openwaApiUrl' || name === 'gowaBaseUrl') {
      let url: URL;
      try {
        url = new URL(value);
      } catch {
        return NextResponse.json({ error: name === 'gowaBaseUrl' ? 'INVALID_GOWA_URL' : 'INVALID_OPENWA_URL' }, { status: 400 });
      }
      if (
        !['http:', 'https:'].includes(url.protocol) ||
        url.username ||
        url.password ||
        url.search ||
        url.hash
      ) {
        return NextResponse.json({ error: name === 'gowaBaseUrl' ? 'INVALID_GOWA_URL' : 'INVALID_OPENWA_URL' }, { status: 400 });
      }
    }

    if (['telegramCommandsEnabled', 'telegramSuccessEnabled'].includes(name) && !['true', 'false'].includes(value)) return NextResponse.json({ error: 'INVALID_TELEGRAM_FLAG' }, { status: 400 });
    if (name === 'telegramWebhookSecret' && !/^[A-Za-z0-9_-]{32,256}$/.test(value)) return NextResponse.json({ error: 'INVALID_TELEGRAM_SECRET' }, { status: 400 });
    if (name === 'telegramSuccessChatId' && !/^(?:-100\d{5,20}|@[A-Za-z][A-Za-z0-9_]{4,31})$/.test(value)) return NextResponse.json({ error: 'INVALID_TELEGRAM_CHANNEL' }, { status: 400 });
    if (name === 'telegramSuccessMessageThreadId' && value !== '' && !/^[1-9]\d{0,18}$/.test(value)) return NextResponse.json({ error: 'INVALID_TELEGRAM_TOPIC_ID' }, { status: 400 });
    if (name === 'telegramAdminMappings') {
      try {
        const mappings = parseTelegramMappings(value);
        for (const id of Object.values(mappings)) {
          const [admin] = await getDatabase().select({ role: users.role }).from(users).where(eq(users.id, id)).limit(1);
          if (admin?.role !== 'admin') throw new Error();
        }
      } catch { return NextResponse.json({ error: 'INVALID_TELEGRAM_ADMIN_MAPPING' }, { status: 400 }); }
    }
    updates[name] = value;
  }

  const clear = [...new Set(clearInput)] as IntegrationSettingName[];
  for (const name of clear) {
    if (name in updates) {
      return NextResponse.json(
        { error: 'SETTING_CANNOT_BE_UPDATED_AND_CLEARED' },
        { status: 400 },
      );
    }
    if (isIntegrationSettingEnvironmentOverridden(name)) {
      return NextResponse.json(
        { error: 'SETTING_OVERRIDDEN_BY_ENVIRONMENT', setting: name },
        { status: 409 },
      );
    }
  }

  try {
    const current = await getIntegrationConfig();
    const changingPrimary = 'whatsappProvider' in updates && updates.whatsappProvider !== current.values.whatsappProvider;
    if (changingPrimary && !('whatsappBackupProvider' in updates) && !clear.includes('whatsappBackupProvider')) {
      const previous = current.values.whatsappProvider;
      try {
        if (!isWhatsAppProvider(previous)) throw new Error();
        validateWhatsAppProvider(previous, current.values);
        updates.whatsappBackupProvider = previous;
      } catch { clear.push('whatsappBackupProvider'); }
    }
    const effective = { ...current.values, ...updates };
    for (const name of clear) delete effective[name];
    if (effective.telegramCommandsEnabled === 'true' && (!effective.telegramBotToken || !effective.telegramWebhookSecret || Object.keys(parseTelegramMappings(effective.telegramAdminMappings ?? '{}')).length === 0)) return NextResponse.json({ error: 'TELEGRAM_COMMANDS_REQUIRE_CONFIGURATION' }, { status: 400 });
    if (effective.telegramSuccessEnabled === 'true' && (!effective.telegramBotToken || !effective.telegramSuccessChatId || effective.telegramSuccessChatId === effective.telegramChatId)) return NextResponse.json({ error: 'TELEGRAM_SUCCESS_REQUIRES_SEPARATE_CHANNEL' }, { status: 400 });
    const configured = (provider: string | undefined) => provider === 'fonnte'
      ? Boolean(effective.fonnteToken)
      : provider === 'openwa'
        ? Boolean(effective.openwaApiUrl && effective.openwaApiKey && effective.openwaSessionId)
        : provider === 'gowa'
          ? Boolean(effective.gowaBaseUrl && (effective.gowaDeviceApiKey || (effective.gowaUsername && effective.gowaPassword)) && effective.gowaDeviceId)
          : false;
    if (effective.whatsappBackupProvider && effective.whatsappBackupProvider === effective.whatsappProvider) {
      return NextResponse.json({ error: 'WHATSAPP_BACKUP_MUST_DIFFER' }, { status: 400 });
    }
    if (effective.whatsappBackupProvider && !configured(effective.whatsappBackupProvider)) {
      return NextResponse.json({ error: 'WHATSAPP_BACKUP_REQUIRES_CONFIGURATION' }, { status: 400 });
    }
    if ('whatsappProvider' in updates && !configured(effective.whatsappProvider)) {
      return NextResponse.json({ error: 'WHATSAPP_PROVIDER_REQUIRES_CONFIGURATION' }, { status: 400 });
    }
    try {
      for (const provider of [effective.whatsappProvider, effective.whatsappBackupProvider]) {
        if (isWhatsAppProvider(provider)) validateWhatsAppProvider(provider, effective);
      }
    } catch { return NextResponse.json({ error: 'INVALID_WHATSAPP_CONFIGURATION' }, { status: 400 }); }
    if (effective.enableRealTransactions === 'true') {
      if (
        effective.digiflazzMode !== 'production' ||
        !effective.digiflazzUsername ||
        !effective.digiflazzApiKey
      ) {
        return NextResponse.json(
          { error: 'PRODUCTION_REQUIRES_DIGIFLAZZ_CREDENTIALS' },
          { status: 400 },
        );
      }
    }
    if (effective.listenerEnabled === 'true') {
      const listenerEnvironment = effective.listenerEnvironment === 'production' ? 'production' : 'sandbox';
      if (
        !parseListenerOrigin(effective.listenerOrigin ?? '') ||
        !isListenerApiKey(effective.listenerApiKey ?? '', listenerEnvironment) ||
        Buffer.byteLength(effective.listenerWebhookSecret ?? '', 'utf8') < 32
      ) {
        return NextResponse.json({ error: 'LISTENER_REQUIRES_COMPLETE_CONFIGURATION' }, { status: 400 });
      }
    }
    if (
      effective.activePaymentGateway === 'listener' &&
      (!parseListenerOrigin(effective.listenerOrigin ?? '') ||
        !isListenerApiKey(
          effective.listenerApiKey ?? '',
          effective.listenerEnvironment === 'production' ? 'production' : 'sandbox',
        ))
    ) {
      return NextResponse.json({ error: 'LISTENER_REQUIRES_CREDENTIALS' }, { status: 400 });
    }
    await saveIntegrationSettings(session.user.id, updates, clear);
    const [config, autoSync] = await Promise.all([
      getIntegrationConfig(),
      getDigiflazzAutoSyncConfig(),
    ]);
    return NextResponse.json(snapshotResponse(config, autoSync, resolveWebhookBaseUrl()));
  } catch (error) {
    console.error(
      '[ADMIN_INTEGRATION_SETTINGS_SAVE_FAILED]',
      error instanceof Error ? error.message : 'Unknown settings error',
    );
    return NextResponse.json(
      { error: 'INTEGRATION_SETTINGS_COULD_NOT_BE_SAVED' },
      { status: 503 },
    );
  }
}


