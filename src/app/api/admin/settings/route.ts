import { NextRequest, NextResponse } from 'next/server';
import { getAuth } from '@/lib/server/auth';
import { getAuthSettings } from '@/lib/server/system-config';
import {
  getIntegrationConfig,
  getDigiflazzAutoSyncConfig,
  getTokoVoucherAutoSyncConfig,
  integrationSettingNames,
  isIntegrationSettingEnvironmentOverridden,
  isInternalIntegrationSetting,
  isIntegrationSettingName,
  saveIntegrationSettings,
  type IntegrationSettingName,
  type IntegrationSettingValues,
} from '@/lib/server/integration-settings';
import { webhookSecretProblem } from '@/lib/secret-generate';
import { isListenerApiKey, parseListenerOrigin } from '@/lib/listener-protocol';
import { LISTENER_WEBHOOK_PATH } from '@/lib/listener-webhook';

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
  tokoVoucherAutoSync: Awaited<ReturnType<typeof getTokoVoucherAutoSyncConfig>>,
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
      provider: values.whatsappProvider ?? '',
      providerSource: sources.whatsappProvider,
      providerEditable: sources.whatsappProvider !== 'environment',
      fonnteToken: status('fonnteToken'),
      openwaApiUrl: values.openwaApiUrl ?? '',
      openwaApiUrlSource: sources.openwaApiUrl,
      openwaApiUrlEditable: sources.openwaApiUrl !== 'environment',
      openwaApiKey: status('openwaApiKey'),
      openwaSessionId: values.openwaSessionId ?? '',
      openwaSessionIdSource: sources.openwaSessionId,
      openwaSessionIdEditable: sources.openwaSessionId !== 'environment',
    },
    telegram: {
      botToken: status('telegramBotToken'),
      chatId: values.telegramChatId ?? '',
      chatIdSource: sources.telegramChatId,
      chatIdEditable: sources.telegramChatId !== 'environment',
    },
    digiflazz: {
      username: values.digiflazzUsername ?? '',
      usernameSource: sources.digiflazzUsername,
      usernameEditable: sources.digiflazzUsername !== 'environment',
      apiKey: status('digiflazzApiKey'),
      mode: values.digiflazzMode ?? 'sandbox',
      modeSource: sources.digiflazzMode,
      modeEditable: sources.digiflazzMode !== 'environment',
      enableRealTransactions: values.enableRealTransactions === 'true',
      enableRealTransactionsSource: sources.enableRealTransactions,
      enableRealTransactionsEditable:
        sources.enableRealTransactions !== 'environment',
      enabled: values.digiflazzEnabled !== 'false',
      enabledSource: sources.digiflazzEnabled,
      enabledEditable: sources.digiflazzEnabled !== 'environment',
      showProducts: values.digiflazzShowProducts !== 'false',
      showProductsSource: sources.digiflazzShowProducts,
      showProductsEditable: sources.digiflazzShowProducts !== 'environment',
      postpaidEnabled: values.digiflazzPostpaidEnabled === 'true',
      postpaidEnabledSource: sources.digiflazzPostpaidEnabled,
      postpaidEnabledEditable: sources.digiflazzPostpaidEnabled !== 'environment',
      webhookSecret: status('digiflazzWebhookSecret'),
      webhookUrl: `${webhookBaseUrl}/api/digiflazz/webhook`,
      webhookUrlReachable: isPublicWebhookBase(webhookBaseUrl),
      autoSync,
    },
    listener: {
      origin: values.listenerOrigin ?? '',
      originStatus: status('listenerOrigin'),
      apiKey: status('listenerApiKey'),
      environment: values.listenerEnvironment ?? 'sandbox',
      environmentStatus: status('listenerEnvironment'),
      qrisId: values.listenerQrisId ?? '',
      qrisIdStatus: status('listenerQrisId'),
      enabled: values.listenerEnabled === 'true',
      enabledStatus: status('listenerEnabled'),
      allowGuestOrders: values.listenerAllowGuestOrders === 'true',
      allowGuestOrdersStatus: status('listenerAllowGuestOrders'),
      webhookSecret: status('listenerWebhookSecret'),
      webhookUrl: `${webhookBaseUrl}${LISTENER_WEBHOOK_PATH}`,
      webhookUrlReachable: isPublicWebhookBase(webhookBaseUrl) && webhookBaseUrl.startsWith('https://'),
      activePaymentGateway: values.activePaymentGateway ?? 'none',
      activePaymentGatewaySource: sources.activePaymentGateway,
      activePaymentGatewayEditable: sources.activePaymentGateway !== 'environment',
    },
    tokovoucher: {
      memberCode: values.tokovoucherMemberCode ?? '',
      memberCodeSource: sources.tokovoucherMemberCode,
      memberCodeEditable: sources.tokovoucherMemberCode !== 'environment',
      secret: status('tokovoucherSecret'),
      defaultSignature: status('tokovoucherDefaultSignature'),
      mode: values.tokovoucherMode === 'production' ? 'production' : 'sandbox',
      modeSource: sources.tokovoucherMode,
      modeEditable: sources.tokovoucherMode !== 'environment',
      enableRealTransactions: values.tokovoucherEnableRealTransactions === 'true',
      enableRealTransactionsSource: sources.tokovoucherEnableRealTransactions,
      enableRealTransactionsEditable:
        sources.tokovoucherEnableRealTransactions !== 'environment',
      enabled: values.tokovoucherEnabled === 'true',
      enabledSource: sources.tokovoucherEnabled,
      enabledEditable: sources.tokovoucherEnabled !== 'environment',
      showProducts: values.tokovoucherShowProducts !== 'false',
      showProductsSource: sources.tokovoucherShowProducts,
      showProductsEditable: sources.tokovoucherShowProducts !== 'environment',
      postpaidEnabled: values.tokovoucherPostpaidEnabled === 'true',
      postpaidEnabledSource: sources.tokovoucherPostpaidEnabled,
      postpaidEnabledEditable: sources.tokovoucherPostpaidEnabled !== 'environment',
      webhookUrl: `${webhookBaseUrl}/api/tokovoucher/webhook`,
      webhookUrlReachable: isPublicWebhookBase(webhookBaseUrl),
      autoSync: tokoVoucherAutoSync,
    },
  };
}

export async function GET(request: NextRequest) {
  const session = await getAuth().api.getSession({ headers: request.headers });
  if (session?.user.role !== 'admin') {
    return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
  }

  try {
    const [config, autoSync, tokoVoucherAutoSync] = await Promise.all([
      getIntegrationConfig(),
      getDigiflazzAutoSyncConfig(),
      getTokoVoucherAutoSyncConfig(),
    ]);
    return NextResponse.json(snapshotResponse(config, autoSync, tokoVoucherAutoSync, resolveWebhookBaseUrl()));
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
    if (!value) continue;

    if (isIntegrationSettingEnvironmentOverridden(name)) {
      return NextResponse.json(
        { error: 'SETTING_OVERRIDDEN_BY_ENVIRONMENT', setting: name },
        { status: 409 },
      );
    }

    if (name === 'whatsappProvider' && value !== 'fonnte' && value !== 'openwa') {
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
    if (name === 'tokovoucherMode' && value !== 'sandbox' && value !== 'production') {
      return NextResponse.json({ error: 'INVALID_TOKOVOUCHER_MODE' }, { status: 400 });
    }
    if (
      name === 'tokovoucherEnableRealTransactions' &&
      value !== 'true' &&
      value !== 'false'
    ) {
      return NextResponse.json({ error: 'INVALID_TRANSACTION_FLAG' }, { status: 400 });
    }
    if (
      name === 'tokovoucherAutoSyncEnabled' &&
      value !== 'true' &&
      value !== 'false'
    ) {
      return NextResponse.json({ error: 'INVALID_TRANSACTION_FLAG' }, { status: 400 });
    }
    if (
      name === 'tokovoucherAutoSyncIntervalDays' &&
      !['7', '14', '30'].includes(value)
    ) {
      return NextResponse.json({ error: 'INVALID_AUTO_SYNC_INTERVAL' }, { status: 400 });
    }
    if (
      (name === 'digiflazzEnabled' || name === 'tokovoucherEnabled') &&
      value !== 'true' &&
      value !== 'false'
    ) {
      return NextResponse.json({ error: 'INVALID_VENDOR_SWITCH' }, { status: 400 });
    }
    if (
      (name === 'digiflazzShowProducts' || name === 'tokovoucherShowProducts') &&
      value !== 'true' &&
      value !== 'false'
    ) {
      return NextResponse.json({ error: 'INVALID_VENDOR_SWITCH' }, { status: 400 });
    }
    if (
      (name === 'digiflazzPostpaidEnabled' || name === 'tokovoucherPostpaidEnabled') &&
      value !== 'true' &&
      value !== 'false'
    ) {
      return NextResponse.json({ error: 'INVALID_TRANSACTION_FLAG' }, { status: 400 });
    }
    if (name === 'digiflazzWebhookSecret' || name === 'tokovoucherWebhookSecret') {
      // The Digiflazz member panel refuses a secret longer than 100 characters, so
      // storing one would leave the webhook permanently unusable.
      const problem = webhookSecretProblem(name, value);
      if (problem === 'TOO_SHORT') {
        return NextResponse.json({ error: 'WEBHOOK_SECRET_TOO_SHORT' }, { status: 400 });
      }
      if (problem === 'TOO_LONG') {
        return NextResponse.json({ error: 'WEBHOOK_SECRET_TOO_LONG' }, { status: 400 });
      }
      if (problem === 'INVALID_CHARACTERS') {
        // The member panel hides this behind a length error, so it is rejected
        // here with the real reason instead of being stored unusably.
        return NextResponse.json(
          { error: 'WEBHOOK_SECRET_INVALID_CHARACTERS' },
          { status: 400 },
        );
      }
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
    if (name === 'openwaApiUrl') {
      let url: URL;
      try {
        url = new URL(value);
      } catch {
        return NextResponse.json({ error: 'INVALID_OPENWA_URL' }, { status: 400 });
      }
      if (
        (url.protocol !== 'http:' && url.protocol !== 'https:') ||
        url.username ||
        url.password ||
        url.search ||
        url.hash
      ) {
        return NextResponse.json({ error: 'INVALID_OPENWA_URL' }, { status: 400 });
      }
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
    const effective = { ...current.values, ...updates };
    for (const name of clear) delete effective[name];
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
    const [config, autoSync, tokoVoucherAutoSync] = await Promise.all([
      getIntegrationConfig(),
      getDigiflazzAutoSyncConfig(),
      getTokoVoucherAutoSyncConfig(),
    ]);
    return NextResponse.json(snapshotResponse(config, autoSync, tokoVoucherAutoSync, resolveWebhookBaseUrl()));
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
