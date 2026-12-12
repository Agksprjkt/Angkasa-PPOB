import 'server-only';

import {
  defaultSystemConfig,
  parseSystemConfig,
  resolveAuthSettings,
  resolveTurnstileKeys,
  type DatabaseConfig,
  type FeaturedMode,
  type AuthOriginsConfig,
  type SystemConfig,
} from '@/lib/system-config-core';
import { readSystemConfig, readSystemConfigWithoutSecrets, writeSystemConfig } from './system-config-store';

export type SystemConfigSource = 'environment' | 'dashboard';

export type SystemConfigSnapshot = {
  config: SystemConfig;
  sources: {
    authBaseUrl: SystemConfigSource;
    trustedOrigins: SystemConfigSource;
    googleClientId: SystemConfigSource;
    googleClientSecret: SystemConfigSource;
    turnstileSiteKey: SystemConfigSource;
    turnstileSecretKey: SystemConfigSource;
    resendApiKey: SystemConfigSource;
    resendFromAddress: SystemConfigSource;
    databaseProvider: SystemConfigSource;
    databaseUrl: SystemConfigSource;
    redisUrl: SystemConfigSource;
    storageDriver: SystemConfigSource;
  };
  running: { provider: 'sqlite' | 'postgres'; storageDriver: 'local' | 's3' };
  restartRequired: boolean;
};

function environmentDatabaseUrl() {
  if (process.env.DATABASE_URL_FILE) return 'DATABASE_URL_FILE';
  if (process.env.DATABASE_URL?.trim()) return 'DATABASE_URL';
  return null;
}

// Environment variables keep overriding the dashboard, matching the integration
// settings panel. `DATABASE_MODE_FILE` is handled by database-mode.ts.
export function getSystemConfig(): SystemConfig {
  const stored = readSystemConfig();
  const provider = process.env.DATABASE_PROVIDER?.trim().toLowerCase();
  const googleClientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const googleClientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  const resendApiKey = process.env.RESEND_API_KEY?.trim();
  const resendFromAddress = process.env.RESEND_FROM_EMAIL?.trim();

  return {
    ...stored,
    auth: {
      ...getAuthSettingsFrom(stored.auth),
      turnstileSiteKey: process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() || stored.auth.turnstileSiteKey,
      turnstileSecretKey: process.env.TURNSTILE_SECRET_KEY?.trim() || stored.auth.turnstileSecretKey,
      google: {
        ...stored.auth.google,
        clientId: googleClientId || stored.auth.google.clientId,
        clientSecret: googleClientSecret || stored.auth.google.clientSecret,
      },
    },
    email: {
      ...stored.email,
      resendApiKey: resendApiKey || stored.email.resendApiKey,
      fromAddress: resendFromAddress || stored.email.fromAddress,
    },
    database: {
      ...stored.database,
      provider: provider === 'postgres' || provider === 'sqlite'
        ? provider
        : stored.database.provider,
    },
    redis: {
      ...stored.redis,
      enabled: process.env.REDIS_URL?.trim() ? true : stored.redis.enabled,
    },
  };
}

function getAuthSettingsFrom(stored: AuthOriginsConfig): AuthOriginsConfig {
  return resolveAuthSettings(
    stored,
    process.env.BETTER_AUTH_URL,
    process.env.BETTER_AUTH_TRUSTED_ORIGINS,
  );
}

export function getAuthSettings(): AuthOriginsConfig {
  const config = readSystemConfigWithoutSecrets();
  return getAuthSettingsFrom(config.auth);
}

export function getGoogleOAuthSettings() {
  const { auth } = getSystemConfig();
  return auth.google;
}

export function getTurnstileSettings() {
  const config = getSystemConfig();
  const { auth } = config;
  const keys = resolveTurnstileKeys(auth.turnstileSiteKey, auth.turnstileSecretKey);
  return {
    siteKey: keys.siteKey,
    secretKey: keys.secretKey,
    allowedHostnames: [...new Set([
      new URL(auth.baseUrl).hostname,
      ...auth.trustedOrigins.flatMap((origin) => {
        try {
          return [new URL(origin).hostname];
        } catch {
          return [];
        }
      }),
    ])],
  };
}

export function getEmailSettings() {
  return getSystemConfig().email;
}

export function getDatabaseConfig(): DatabaseConfig {
  return getSystemConfig().database;
}

// The built-in storefront switch. The proxy reads this on every page request so
// a dashboard change takes effect immediately, with no restart. A corrupt or
// unreadable config must not take the whole site down, so it fails open.
export function getStorefrontEnabled(): boolean {
  try {
    return readSystemConfigWithoutSecrets().storefront.enabled;
  } catch (error) {
    console.error(
      '[STOREFRONT_CONFIG_READ_FAILED]',
      error instanceof Error ? error.message : 'Unknown system config error',
    );
    return defaultSystemConfig.storefront.enabled;
  }
}

export function getFeaturedMode(): FeaturedMode {
  return readSystemConfigWithoutSecrets().storefront.featuredMode;
}

export function saveSystemConfig(config: SystemConfig) {
  writeSystemConfig(parseSystemConfig(config));
}

export function getSystemConfigSnapshot(
  running: { provider: 'sqlite' | 'postgres'; storageDriver: 'local' | 's3' },
): SystemConfigSnapshot {
  const config = getSystemConfig();
  const databaseUrlSource = environmentDatabaseUrl();
  const provider = process.env.DATABASE_PROVIDER?.trim().toLowerCase();

  return {
    config,
    sources: {
      authBaseUrl: process.env.BETTER_AUTH_URL?.trim() ? 'environment' : 'dashboard',
      trustedOrigins: process.env.BETTER_AUTH_TRUSTED_ORIGINS?.trim()
        ? 'environment'
        : 'dashboard',
      googleClientId: process.env.GOOGLE_CLIENT_ID?.trim() ? 'environment' : 'dashboard',
      googleClientSecret: process.env.GOOGLE_CLIENT_SECRET?.trim()
        ? 'environment'
        : 'dashboard',
      turnstileSiteKey: process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() ? 'environment' : 'dashboard',
      turnstileSecretKey: process.env.TURNSTILE_SECRET_KEY?.trim() ? 'environment' : 'dashboard',
      resendApiKey: process.env.RESEND_API_KEY?.trim() ? 'environment' : 'dashboard',
      resendFromAddress: process.env.RESEND_FROM_EMAIL?.trim()
        ? 'environment'
        : 'dashboard',
      databaseProvider:
        provider === 'postgres' || provider === 'sqlite' ? 'environment' : 'dashboard',
      databaseUrl: databaseUrlSource ? 'environment' : 'dashboard',
      redisUrl: process.env.REDIS_URL?.trim() ? 'environment' : 'dashboard',
      storageDriver: 'dashboard',
    },
    running,
    restartRequired:
      config.database.provider !== running.provider ||
      config.storage.driver !== running.storageDriver,
  };
}

export { defaultSystemConfig };
