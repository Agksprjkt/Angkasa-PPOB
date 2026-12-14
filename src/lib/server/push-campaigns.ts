import { eq, inArray, lte } from 'drizzle-orm';
import { getDatabase } from '@/lib/server/db/client';
import { pushCampaigns, pushSubscriptions, users } from '@/lib/server/db/schema';
import { nextPromotionCampaignRun } from '@/lib/promotion-campaign-core';
import { sendPromotionPush } from '@/lib/server/web-push';

export async function processDuePushCampaigns(campaignId?: string) {
  const db = getDatabase();
  const cutoff = new Date();
  const due = campaignId
    ? [{ id: campaignId }]
    : await db.select({ id: pushCampaigns.id }).from(pushCampaigns)
      .where(lte(pushCampaigns.nextRunAt, cutoff)).limit(50);
  const results = await Promise.all(due.map(async ({ id }) => {
    const campaign = await db.select().from(pushCampaigns).where(eq(pushCampaigns.id, id)).limit(1).then(rows => rows[0]);
    if (!campaign || (!campaignId && (!campaign.nextRunAt || campaign.nextRunAt > new Date()))) return { id, skipped: true };
    const recipients = await db.select({
      id: pushSubscriptions.id,
      subscriptionEncrypted: pushSubscriptions.subscriptionEncrypted,
      userId: pushSubscriptions.userId,
    }).from(pushSubscriptions)
      .innerJoin(users, eq(users.id, pushSubscriptions.userId))
      .where(inArray(users.role, ['user', 'agent']));
    const deliveries = await Promise.all(recipients.map(async (row): Promise<{
      id: string;
      result?: Awaited<ReturnType<typeof sendPromotionPush>>;
      error?: string;
    }> => {
      try {
        return {
          id: row.id,
          result: await sendPromotionPush(row.subscriptionEncrypted, {
            title: campaign.title, body: campaign.body, url: campaign.url,
          }),
        };
      } catch (error) {
        return { id: row.id, error: error instanceof Error ? error.name : 'unknown' };
      }
    }));
    const sent = deliveries.filter(delivery => delivery.result?.sent).length;
    const expiredIds = deliveries.filter(delivery => delivery.result?.expired).map(delivery => delivery.id);
    const failed = deliveries.length - sent;
    if (expiredIds.length) await db.delete(pushSubscriptions).where(inArray(pushSubscriptions.id, expiredIds));
    for (const delivery of deliveries) {
      if (delivery.error) console.error('[PUSH_CAMPAIGN_DELIVERY_FAILED]', delivery.error);
      else if (!delivery.result?.sent) console.error('[PUSH_CAMPAIGN_DELIVERY_FAILED]', delivery.result?.statusCode ?? 'unknown');
    }
    const now = new Date();
    await db.update(pushCampaigns).set({
      lastSentAt: now, sentCount: campaign.sentCount + 1,
      nextRunAt: campaign.frequency === 'once' ? null : nextPromotionCampaignRun(campaign.frequency, campaign.nextRunAt ?? now),
      updatedAt: now,
    }).where(eq(pushCampaigns.id, id));
    return { id, sent, failed, recipients: deliveries.length, statusCodes: deliveries.flatMap(delivery => delivery.error ? ['error'] : delivery.result && !delivery.result.sent ? [String(delivery.result.statusCode ?? 'unknown')] : []) };
  }));
  return campaignId ? results[0] : { processed: results.length, results };
}
