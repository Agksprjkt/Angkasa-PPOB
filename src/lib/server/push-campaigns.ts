import { eq, lte } from 'drizzle-orm';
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
    const recipients = await db.select({ subscriptionEncrypted: pushSubscriptions.subscriptionEncrypted })
      .from(pushSubscriptions).innerJoin(users, eq(users.id, pushSubscriptions.userId)).where(eq(users.role, 'user'));
    const deliveries = await Promise.allSettled(recipients.map(row => sendPromotionPush(row.subscriptionEncrypted, {
      title: campaign.title, body: campaign.body, url: campaign.url,
    })));
    const sent = deliveries.filter(result => result.status === 'fulfilled' && result.value).length;
    const failed = deliveries.length - sent;
    const now = new Date();
    await db.update(pushCampaigns).set({
      lastSentAt: now, sentCount: campaign.sentCount + 1,
      nextRunAt: campaign.frequency === 'once' ? null : nextPromotionCampaignRun(campaign.frequency, campaign.nextRunAt ?? now),
      updatedAt: now,
    }).where(eq(pushCampaigns.id, id));
    return { id, sent, failed, recipients: deliveries.length };
  }));
  return campaignId ? results[0] : { processed: results.length, results };
}
