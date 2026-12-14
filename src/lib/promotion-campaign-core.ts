export type PromotionCampaignSchedule = {
  frequency: 'once' | 'daily' | 'weekly' | 'monthly';
  nextRunAt: Date;
};

export function nextPromotionCampaignRun(
  frequency: PromotionCampaignSchedule['frequency'],
  from: Date,
): Date {
  const next = new Date(from);
  if (frequency === 'daily') next.setUTCDate(next.getUTCDate() + 1);
  if (frequency === 'weekly') next.setUTCDate(next.getUTCDate() + 7);
  if (frequency === 'monthly') {
    const day = next.getUTCDate();
    next.setUTCDate(1);
    next.setUTCMonth(next.getUTCMonth() + 1);
    const lastDay = new Date(Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0)).getUTCDate();
    next.setUTCDate(Math.min(day, lastDay));
  }
  return next;
}
