import test from 'node:test';
import assert from 'node:assert/strict';
import { nextPromotionCampaignRun } from '../src/lib/promotion-campaign-core.ts';

test('recurring promotions advance daily and monthly without overflowing month end', () => {
  const start = new Date('2026-01-31T10:00:00.000Z');
  assert.equal(nextPromotionCampaignRun('daily', start).toISOString(), '2026-02-01T10:00:00.000Z');
  assert.equal(nextPromotionCampaignRun('monthly', start).toISOString(), '2026-02-28T10:00:00.000Z');
  assert.equal(nextPromotionCampaignRun('weekly', start).toISOString(), '2026-02-07T10:00:00.000Z');
  assert.equal(nextPromotionCampaignRun('once', start).toISOString(), start.toISOString());
});
