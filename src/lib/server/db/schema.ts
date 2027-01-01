import 'server-only';

import * as postgresSchema from './schema.postgres';
import * as sqliteSchema from './schema.sqlite';
import { databaseMode } from './database-mode';

const activeSchema = databaseMode === 'postgres'
  ? postgresSchema
  : sqliteSchema;

// Both dialect schemas have the same application fields; their column types differ only at the driver boundary.
const schema = activeSchema as unknown as typeof sqliteSchema;

export const {
  telegramJobs,
  telegramActions,
  telegramRuntime,
  accountIdCounter,
  users,
  pushSubscriptions,
  pushCampaigns,
  transactionPins,
  sessions,
  accounts,
  verifications,
  products,
  customProductCategories,
  billInquiries,
  promotionalBanners,
  featuredProducts,
  flashSaleOffers,
  flashSaleReservations,
  vouchers,
  voucherProducts,
  voucherRedemptions,
  productProviderSettings,
  invoices,
  transactions,
  balanceLedger,
  deposits,
  paymentMethods,
  webhookEvents,
  webhookLogs,
  integrationSettings,
  storeSettings,
  legalDocuments,
  blogPosts,
  orderLookupChallenges,
  orderLookupRateLimits,
  orderLookupGrants,
} = schema;

export default schema;
