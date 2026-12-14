import 'server-only';

import { createHash, randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { setVapidDetails, sendNotification, type PushSubscription } from 'web-push';
import { getDatabase } from '@/lib/server/db/client';
import { pushSubscriptions } from '@/lib/server/db/schema';
import { decryptSecret, encryptSecret } from '@/lib/server/integration-settings-crypto';
import { getIntegrationConfig } from '@/lib/server/integration-settings';
import { isValidVapidKeyPair, isValidVapidSubject } from '@/lib/vapid-core';

const AAD = 'buyer-web-push-subscription';

export type WebPushConfig = {
  publicKey: string;
  privateKey: string;
  subject: string;
  sources: {
    publicKey: 'environment' | 'dashboard' | 'unset';
    privateKey: 'environment' | 'dashboard' | 'unset';
    subject: 'environment' | 'dashboard' | 'unset';
  };
};

export async function getWebPushConfig(): Promise<WebPushConfig & { enabled: boolean }> {
  const { values, sources } = await getIntegrationConfig();
  const config: WebPushConfig = {
    publicKey: values.vapidPublicKey?.trim() ?? '',
    privateKey: values.vapidPrivateKey?.trim() ?? '',
    subject: values.vapidSubject?.trim() || 'mailto:admin@angkasapay.store',
    sources: {
      publicKey: sources.vapidPublicKey,
      privateKey: sources.vapidPrivateKey,
      subject: sources.vapidSubject,
    },
  };
  const keyPairConfigured = isValidVapidKeyPair(config.publicKey, config.privateKey) && isValidVapidSubject(config.subject);
  return {
    publicKey: config.publicKey,
    privateKey: config.privateKey,
    subject: config.subject,
    sources: config.sources,
    enabled: keyPairConfigured,
  };
}

async function getPushClient() {
  const config = await getWebPushConfig();
  if (!config.enabled) throw new Error('Web Push is not configured');
  setVapidDetails(config.subject, config.publicKey, config.privateKey);
  return { sendNotification, publicKey: config.publicKey };
}

function endpointHash(endpoint: string) {
  return createHash('sha256').update(endpoint).digest('hex');
}

export async function savePushSubscription(userId: string, subscription: PushSubscription) {
  const db = getDatabase();
  const hash = endpointHash(subscription.endpoint);
  const subscriptionEncrypted = encryptSecret(AAD, JSON.stringify(subscription));
  const existing = await db.select({ id: pushSubscriptions.id })
    .from(pushSubscriptions)
    .where(eq(pushSubscriptions.endpointHash, hash))
    .limit(1)
    .then((rows) => rows[0]);
  if (existing) {
    await db.update(pushSubscriptions).set({ userId, subscriptionEncrypted, updatedAt: new Date() })
      .where(eq(pushSubscriptions.id, existing.id));
    return;
  }
  await db.insert(pushSubscriptions).values({
    id: randomUUID(),
    userId,
    endpointHash: hash,
    subscriptionEncrypted,
    updatedAt: new Date(),
  });
}

export async function removePushSubscription(userId: string, endpoint: string) {
  await getDatabase().delete(pushSubscriptions).where(and(eq(pushSubscriptions.userId, userId), eq(pushSubscriptions.endpointHash, endpointHash(endpoint))));
}

export async function sendPromotionPush(subscriptionEncrypted: string, payload: { title: string; body: string; url: string }) {
  const client = await getPushClient();
  try {
    await client.sendNotification(
      JSON.parse(decryptSecret(AAD, subscriptionEncrypted)) as PushSubscription,
      JSON.stringify({ ...payload, type: 'promotion' }),
      { TTL: 60 * 60 * 24 * 7 },
    );
    return { sent: true, expired: false, statusCode: 201 };
  } catch (error) {
    const statusCode = (error as { statusCode?: number }).statusCode;
    if (statusCode === 404 || statusCode === 410) return { sent: false, expired: true, statusCode };
    return { sent: false, expired: false, statusCode: typeof statusCode === 'number' ? statusCode : null };
  }
}

export async function sendOrderStatusPush(userId: string, status: 'success' | 'failed', invoiceId: string) {
  const db = getDatabase();
  const rows = await db.select({ id: pushSubscriptions.id, subscriptionEncrypted: pushSubscriptions.subscriptionEncrypted }).from(pushSubscriptions).where(eq(pushSubscriptions.userId, userId));
  if (rows.length === 0) return;
  const client = await getPushClient();
  await Promise.all(rows.map(async (row) => {
    const subscription = JSON.parse(decryptSecret(AAD, row.subscriptionEncrypted)) as PushSubscription;
    try {
      await client.sendNotification(subscription, JSON.stringify({ status, url: `/invoice/${encodeURIComponent(invoiceId)}` }));
    } catch (error) {
      const code = (error as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) {
        await db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, row.id));
        return;
      }
      throw error;
    }
  }));
}
