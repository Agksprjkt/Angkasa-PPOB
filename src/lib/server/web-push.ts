import 'server-only';

import { createHash, randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { setVapidDetails, sendNotification, type PushSubscription } from 'web-push';
import { getDatabase } from '@/lib/server/db/client';
import { pushSubscriptions } from '@/lib/server/db/schema';
import { decryptSecret, encryptSecret } from '@/lib/server/integration-settings-crypto';

const AAD = 'buyer-web-push-subscription';

export function getVapidPublicKey() {
  return process.env.VAPID_PUBLIC_KEY?.trim() || '';
}

function getPushClient() {
  const publicKey = getVapidPublicKey();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  if (!publicKey || !privateKey) throw new Error('Web Push is not configured');
  const subject = process.env.VAPID_SUBJECT?.trim();
  if (!subject || (!subject.startsWith('mailto:') && !subject.startsWith('https://'))) {
    throw new Error('VAPID_SUBJECT must be mailto: or https URL');
  }
  setVapidDetails(subject, publicKey, privateKey);
  return { sendNotification };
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

export async function sendOrderStatusPush(userId: string, status: 'success' | 'failed', invoiceId: string) {
  const db = getDatabase();
  const rows = await db.select({ id: pushSubscriptions.id, subscriptionEncrypted: pushSubscriptions.subscriptionEncrypted }).from(pushSubscriptions).where(eq(pushSubscriptions.userId, userId));
  const client = getPushClient();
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
