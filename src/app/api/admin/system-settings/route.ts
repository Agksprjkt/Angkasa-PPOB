import { NextRequest, NextResponse } from 'next/server';
import { getAuth, refreshAuthConfig } from '@/lib/server/auth';
import {
  getSystemConfig,
  getSystemConfigSnapshot,
  saveSystemConfig,
} from '@/lib/server/system-config';
import { clearNeonCache } from '@/lib/server/neon-api';
import { parseSystemConfig, type SystemConfig } from '@/lib/system-config-core';
import { testStorageConnection } from '@/lib/server/storage';
import { pingRedis } from '@/lib/server/redis';
import { databaseMode } from '@/lib/server/db/database-mode';
import { readSystemConfig } from '@/lib/server/system-config-store';
import { normalizeAuthBaseUrl, parseFrontendOrigins } from '@/lib/frontend-integration';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const secretFields = [
  'auth.google.clientSecret',
  'auth.turnstileSecretKey',
  'email.resendApiKey',
  'database.password',
  'database.neon.apiKey',
  'redis.password',
  'storage.s3.accessKeyId',
  'storage.s3.secretAccessKey',
] as const;

// The browser never receives a stored secret; it only learns whether one exists.
function redact(config: SystemConfig) {
  const clone = JSON.parse(JSON.stringify(config)) as SystemConfig;
  for (const path of secretFields) {
    const parts = path.split('.');
    let target = clone as unknown as Record<string, unknown>;
    for (const part of parts.slice(0, -1)) {
      target = target[part] as Record<string, unknown>;
    }
    target[parts[parts.length - 1]] = '';
  }
  return clone;
}

function secretsPresent(config: SystemConfig) {
  return {
    googleClientSecret: Boolean(config.auth.google.clientSecret),
    turnstileSecretKey: Boolean(config.auth.turnstileSecretKey),
    resendApiKey: Boolean(config.email.resendApiKey),
    databasePassword: Boolean(config.database.password),
    neonApiKey: Boolean(config.database.neon.apiKey),
    redisPassword: Boolean(config.redis.password),
    s3AccessKeyId: Boolean(config.storage.s3.accessKeyId),
    s3SecretAccessKey: Boolean(config.storage.s3.secretAccessKey),
  };
}

async function requireAdmin(request: NextRequest) {
  const session = await getAuth().api.getSession({ headers: request.headers });
  return session?.user.role === 'admin';
}

// Storage is re-read on every call, so its saved value is the running value.
function snapshot() {
  const config = getSystemConfig();
  return {
    ...getSystemConfigSnapshot({
      provider: databaseMode,
      storageDriver: config.storage.driver,
    }),
    config,
  };
}

function snapshotResponse(includeSecrets: boolean) {
  const { config, sources, running, restartRequired } = snapshot();
  return {
    config: includeSecrets ? config : redact(config),
    secretsPresent: secretsPresent(config),
    sources,
    running,
    restartRequired,
  };
}

export async function GET(request: NextRequest) {
  if (!(await requireAdmin(request))) {
    return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
  }
  try {
    const [redisConnected] = await Promise.all([pingRedis()]);
    return NextResponse.json({ ...snapshotResponse(false), redisConnected });
  } catch (error) {
    console.error(
      '[ADMIN_SYSTEM_SETTINGS_GET_FAILED]',
      error instanceof Error ? error.message : 'Unknown system settings error',
    );
    return NextResponse.json({ error: 'SYSTEM_SETTINGS_UNAVAILABLE' }, { status: 503 });
  }
}

export async function PUT(request: NextRequest) {
  if (!(await requireAdmin(request))) {
    return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
  }
  if (Number(request.headers.get('content-length') ?? 0) > 16_384) {
    return NextResponse.json({ error: 'REQUEST_TOO_LARGE' }, { status: 413 });
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: 'INVALID_JSON' }, { status: 400 });
  }
  if (typeof payload !== 'object' || payload === null) {
    return NextResponse.json({ error: 'INVALID_SETTINGS_BODY' }, { status: 400 });
  }
  const body = payload as { config?: unknown; action?: unknown; clearSecrets?: unknown };
  const action = typeof body.action === 'string' ? body.action : 'save';

  if (action === 'test-storage') {
    try {
      await testStorageConnection();
      return NextResponse.json({ ok: true });
    } catch (error) {
      const code = error instanceof Error ? error.message : 'STORAGE_TEST_FAILED';
      return NextResponse.json({ ok: false, error: code }, { status: 400 });
    }
  }
  if (action !== 'save') {
    return NextResponse.json({ error: 'UNKNOWN_ACTION' }, { status: 400 });
  }
  if (!body.config) {
    return NextResponse.json({ error: 'INVALID_SETTINGS_BODY' }, { status: 400 });
  }

  try {
    const current = getSystemConfig();
    const stored = readSystemConfig();
    const next = parseSystemConfig(body.config);
    if (!String((body.config as SystemConfig).auth?.turnstileSecretKey ?? '').trim()) {
      next.auth.turnstileSecretKey = stored.auth.turnstileSecretKey;
    }
    if (process.env.BETTER_AUTH_URL?.trim()) {
      next.auth.baseUrl = stored.auth.baseUrl;
    }
    if (process.env.BETTER_AUTH_TRUSTED_ORIGINS?.trim()) {
      next.auth.trustedOrigins = stored.auth.trustedOrigins;
    }
    if (process.env.GOOGLE_CLIENT_ID?.trim()) {
      next.auth.google.clientId = stored.auth.google.clientId;
    }
    if (process.env.GOOGLE_CLIENT_SECRET?.trim()) {
      next.auth.google.clientSecret = stored.auth.google.clientSecret;
    } else if (!next.auth.google.clientSecret) {
      next.auth.google.clientSecret = stored.auth.google.clientSecret;
    }
    const clearTurnstileSecret = Array.isArray(body.clearSecrets) &&
      body.clearSecrets.includes('auth.turnstileSecretKey');
    if (process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim()) {
      next.auth.turnstileSiteKey = stored.auth.turnstileSiteKey;
    }
    if (process.env.TURNSTILE_SECRET_KEY?.trim()) {
      next.auth.turnstileSecretKey = stored.auth.turnstileSecretKey;
    } else if (!clearTurnstileSecret && !next.auth.turnstileSecretKey.trim()) {
      next.auth.turnstileSecretKey = stored.auth.turnstileSecretKey;
    }
    if (process.env.RESEND_API_KEY?.trim()) {
      next.email.resendApiKey = stored.email.resendApiKey;
    } else if (!next.email.resendApiKey) {
      next.email.resendApiKey = stored.email.resendApiKey;
    }
    if (process.env.RESEND_FROM_EMAIL?.trim()) {
      next.email.fromAddress = stored.email.fromAddress;
    }
    // Empty secret fields mean "keep the stored value"; the UI cannot echo them back.
    if (!next.database.password) next.database.password = current.database.password;
    if (!next.database.neon.apiKey) next.database.neon.apiKey = current.database.neon.apiKey;
    if (!next.redis.password) next.redis.password = current.redis.password;
    if (!next.storage.s3.accessKeyId) next.storage.s3.accessKeyId = current.storage.s3.accessKeyId;
    if (!next.storage.s3.secretAccessKey) {
      next.storage.s3.secretAccessKey = current.storage.s3.secretAccessKey;
    }
    if (Array.isArray(body.clearSecrets)) {
      for (const field of body.clearSecrets) {
        if (typeof field === 'string') clearSecret(next, field);
      }
    }

    if (clearTurnstileSecret && !process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim()) {
      next.auth.turnstileSiteKey = '';
    }
    const effectiveTurnstileSiteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim()
      || next.auth.turnstileSiteKey;
    const effectiveTurnstileSecretKey = process.env.TURNSTILE_SECRET_KEY?.trim()
      || next.auth.turnstileSecretKey;
    if (Boolean(effectiveTurnstileSiteKey.trim()) !== Boolean(effectiveTurnstileSecretKey.trim())) {
      throw new Error('INVALID_TURNSTILE_CONFIG');
    }
    validateConfig(next);
    saveSystemConfig(next);
    const turnstileSettingsChanged =
      stored.auth.turnstileSiteKey !== next.auth.turnstileSiteKey ||
      stored.auth.turnstileSecretKey !== next.auth.turnstileSecretKey;
    const googleSettingsChanged =
      JSON.stringify(stored.auth.google) !== JSON.stringify(next.auth.google);
    if (
      (!process.env.BETTER_AUTH_URL?.trim() &&
        next.auth.baseUrl !== stored.auth.baseUrl) ||
      (!process.env.BETTER_AUTH_TRUSTED_ORIGINS?.trim() &&
        JSON.stringify(next.auth.trustedOrigins) !==
          JSON.stringify(stored.auth.trustedOrigins)) ||
      googleSettingsChanged ||
      turnstileSettingsChanged
    ) {
      refreshAuthConfig();
    }
    clearNeonCache();
    return NextResponse.json(snapshotResponse(false));
  } catch (error) {
    const code = error instanceof Error ? error.message : 'SYSTEM_SETTINGS_SAVE_FAILED';
    if (code.startsWith('INVALID_')) {
      return NextResponse.json({ error: code }, { status: 400 });
    }
    console.error('[ADMIN_SYSTEM_SETTINGS_SAVE_FAILED]', code);
    return NextResponse.json({ error: 'SYSTEM_SETTINGS_COULD_NOT_BE_SAVED' }, { status: 503 });
  }
}

function clearSecret(config: SystemConfig, field: string) {
  if (!(secretFields as readonly string[]).includes(field)) return;
  const parts = field.split('.');
  let target = config as unknown as Record<string, unknown>;
  for (const part of parts.slice(0, -1)) {
    target = target[part] as Record<string, unknown>;
  }
  target[parts[parts.length - 1]] = '';
}

function validateConfig(config: SystemConfig) {
  const { auth, email, database, storage, redis } = config;
  if (!process.env.BETTER_AUTH_URL?.trim()) {
    try {
      auth.baseUrl = normalizeAuthBaseUrl(auth.baseUrl);
    } catch {
      throw new Error('INVALID_AUTH_BASE_URL');
    }
  }
  if (!process.env.BETTER_AUTH_TRUSTED_ORIGINS?.trim()) {
    try {
      auth.trustedOrigins = parseFrontendOrigins(auth.trustedOrigins.join('\n'));
    } catch {
      throw new Error('INVALID_FRONTEND_ORIGINS');
    }
  }
  const googleClientId =
    process.env.GOOGLE_CLIENT_ID?.trim() || auth.google.clientId;
  const googleClientSecret =
    process.env.GOOGLE_CLIENT_SECRET?.trim() || auth.google.clientSecret;
  if (auth.google.enabled && (!googleClientId || !googleClientSecret)) {
    throw new Error('INVALID_GOOGLE_OAUTH_CREDENTIALS');
  }
  const resendApiKey = process.env.RESEND_API_KEY?.trim() || email.resendApiKey;
  const resendFromAddress =
    process.env.RESEND_FROM_EMAIL?.trim() || email.fromAddress;
  const senderAddress = /<([^<>]+)>/.exec(resendFromAddress)?.[1] ?? resendFromAddress;
  if (
    (resendApiKey || resendFromAddress) &&
    (!resendApiKey || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(senderAddress))
  ) {
    throw new Error('INVALID_RESEND_EMAIL_SETTINGS');
  }
  if (!/^[A-Za-z_][A-Za-z0-9_]{0,62}$/.test(database.schema)) {
    throw new Error('INVALID_DATABASE_SCHEMA');
  }
  if (database.url && !/^postgres(ql)?:\/\//.test(database.url)) {
    throw new Error('INVALID_DATABASE_URL');
  }
  if (database.urlDirect && !/^postgres(ql)?:\/\//.test(database.urlDirect)) {
    throw new Error('INVALID_DATABASE_URL_DIRECT');
  }
  if (redis.url && !/^rediss?:\/\//.test(redis.url)) {
    throw new Error('INVALID_REDIS_URL');
  }
  if (storage.localPath.includes('..')) throw new Error('INVALID_STORAGE_PATH');
  if (storage.driver !== 's3') return;

  const { s3 } = storage;
  if (!s3.endpoint || !s3.bucket) throw new Error('INVALID_S3_REQUIRED_FIELDS');
  let endpoint: URL;
  try {
    endpoint = new URL(s3.endpoint);
  } catch {
    throw new Error('INVALID_S3_ENDPOINT');
  }
  // Plain HTTP is only acceptable for a local MinIO-style endpoint.
  const privateHost = ['localhost', '127.0.0.1', '::1'].includes(endpoint.hostname) ||
    /^10\./.test(endpoint.hostname) ||
    /^192\.168\./.test(endpoint.hostname) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(endpoint.hostname);
  if (endpoint.protocol !== 'https:' && !(endpoint.protocol === 'http:' && privateHost)) {
    throw new Error('INVALID_S3_ENDPOINT_PROTOCOL');
  }
  if (endpoint.username || endpoint.password) throw new Error('INVALID_S3_ENDPOINT');
}
