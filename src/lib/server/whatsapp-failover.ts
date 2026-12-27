import 'server-only';
import { randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { getDatabase } from './db/client';
import { integrationSettings } from './db/schema';
import { decryptIntegrationSetting, encryptIntegrationSetting } from './integration-settings-crypto';
import { getWhatsAppConfig } from './integration-settings';
import { acquireRedisLease, writeRedisJson } from './redis';
import type { WhatsAppConfig, WhatsAppProviderId } from './whatsapp-config';
import type { DeliveryStore, FailoverState } from './whatsapp-delivery';
export type { WhatsAppProviderId } from './whatsapp-config';

const name = 'whatsappRuntimeState';
const cacheKey = 'ppob:whatsapp:runtime:v2';
type StoredState = FailoverState & { config: string; owner: string | null; expires: number };
const identity = (config: WhatsAppConfig) => JSON.stringify(config);

export function createWhatsAppDeliveryStore(config: WhatsAppConfig): DeliveryStore {
  const db = getDatabase();
  let encrypted: string | null = null;
  let stored: StoredState;
  let redisLease: Awaited<ReturnType<typeof acquireRedisLease>>;
  const owner = randomUUID();
  const configIdentity = identity(config);
  async function replace(next: StoredState) {
    const value = encryptIntegrationSetting(name, JSON.stringify(next));
    const changed = encrypted === null
      ? await db.insert(integrationSettings).values({ name, encryptedValue: value }).onConflictDoNothing().returning({ name: integrationSettings.name })
      : await db.update(integrationSettings).set({ encryptedValue: value, updatedAt: new Date() }).where(and(eq(integrationSettings.name, name), eq(integrationSettings.encryptedValue, encrypted))).returning({ name: integrationSettings.name });
    if (changed.length !== 1) return false;
    encrypted = value; stored = next;
    // Redis is advisory only. Never read it to authorize delivery or a transition.
    try { await writeRedisJson(cacheKey, { active: next.active, failures: next.failures }, 60); } catch { /* DB remains authoritative. */ }
    return true;
  }
  return {
    async acquire() {
      if (identity(await getWhatsAppConfig()) !== configIdentity) throw new Error('WHATSAPP_CONFIGURATION_CHANGED');
      try { redisLease = await acquireRedisLease(cacheKey + ':lease', 120_000); } catch { redisLease = null; }
      try {
        // Redis contention is only a hint: the DB lease also protects Redis-down callers.
        for (let attempt = 0; attempt < 8; attempt++) {
          const [row] = await db.select().from(integrationSettings).where(eq(integrationSettings.name, name));
          encrypted = row?.encryptedValue ?? null;
          const previous: StoredState | null = row ? JSON.parse(decryptIntegrationSetting(name, row.encryptedValue)) : null;
          if (previous?.owner && previous.expires > Date.now()) throw new Error('WHATSAPP_DELIVERY_BUSY');
          const next: StoredState = previous?.config === configIdentity
            ? { ...previous, owner, expires: Date.now() + 120_000 }
            : { config: configIdentity, active: config.provider as WhatsAppProviderId, failures: 0, probeAfter: 0, owner, expires: Date.now() + 120_000 };
          if (await replace(next)) {
            if (identity(await getWhatsAppConfig()) !== configIdentity) {
              await replace({ ...next, owner: null, expires: 0 });
              throw new Error('WHATSAPP_CONFIGURATION_CHANGED');
            }
            return { active: next.active, failures: next.failures, probeAfter: next.probeAfter };
          }
        }
        throw new Error('WHATSAPP_STATE_CONTENTION');
      } catch (error) {
        await redisLease?.release?.();
        throw error;
      }
    },
    async save(state) {
      if (!stored || stored.owner !== owner || stored.expires <= Date.now() || !await replace({ ...stored, ...state })) throw new Error('WHATSAPP_STATE_LEASE_LOST');
    },
    async release() {
      try { if (stored?.owner === owner) await replace({ ...stored, owner: null, expires: 0 }); }
      finally { await redisLease?.release?.(); }
    },
  };
}
export async function getWhatsAppFailoverStatus(primary: WhatsAppProviderId, backup: WhatsAppProviderId | null) {
  const config = await getWhatsAppConfig();
  const [row] = await getDatabase().select().from(integrationSettings).where(eq(integrationSettings.name, name));
  const stored: StoredState | null = row ? JSON.parse(decryptIntegrationSetting(name, row.encryptedValue)) : null;
  const active = stored?.config === identity(config) ? stored.active : primary;
  return { active, failoverActive: Boolean(backup && active === backup) };
}
