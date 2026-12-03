import { NextRequest, NextResponse } from 'next/server';
import { getAuth } from '@/lib/server/auth';
import {
  getTokoVoucherAutoSyncConfig,
  getTokoVoucherConfig,
  isIntegrationSettingEnvironmentOverridden,
  saveTokoVoucherAutoSyncState,
} from '@/lib/server/integration-settings';
import {
  getNextDigiflazzProductSyncAt,
  productSyncIntervals,
  type ProductSyncInterval,
} from '@/lib/digiflazz-product-sync-schedule';

export const runtime = 'nodejs';

export async function PUT(request: NextRequest) {
  const session = await getAuth().api.getSession({ headers: request.headers });
  if (session?.user.role !== 'admin') {
    return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
  }

  if (
    isIntegrationSettingEnvironmentOverridden('tokovoucherAutoSyncEnabled') ||
    isIntegrationSettingEnvironmentOverridden('tokovoucherAutoSyncInterval')
  ) {
    return NextResponse.json(
      { error: 'AUTO_SYNC_OVERRIDDEN_BY_ENVIRONMENT' },
      { status: 409 },
    );
  }

  const contentLength = Number(request.headers.get('content-length') ?? 0);
  if (contentLength > 4096) {
    return NextResponse.json({ error: 'REQUEST_TOO_LARGE' }, { status: 413 });
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: 'INVALID_JSON' }, { status: 400 });
  }
  if (
    typeof payload !== 'object' ||
    payload === null ||
    Array.isArray(payload) ||
    Object.keys(payload).length !== 2 ||
    !('enabled' in payload) ||
    typeof payload.enabled !== 'boolean' ||
    !('interval' in payload) ||
    typeof payload.interval !== 'string' ||
    !(productSyncIntervals as readonly string[]).includes(payload.interval)
  ) {
    return NextResponse.json({ error: 'INVALID_AUTO_SYNC_SETTINGS' }, { status: 400 });
  }

  const enabled = payload.enabled;
  const interval = payload.interval as ProductSyncInterval;
  try {
    if (enabled) {
      const config = await getTokoVoucherConfig();
      if (!config.memberCode || !config.secret) {
        return NextResponse.json(
          { error: 'TOKOVOUCHER_CREDENTIALS_NOT_CONFIGURED' },
          { status: 400 },
        );
      }
    }

    const nextRunAt = enabled
      ? getNextDigiflazzProductSyncAt(new Date(), interval).toISOString()
      : undefined;
    await saveTokoVoucherAutoSyncState({
      enabled,
      interval,
      ...(nextRunAt ? { nextRunAt } : { clearNextRunAt: true }),
    });
    return NextResponse.json({
      autoSync: await getTokoVoucherAutoSyncConfig(),
    });
  } catch (error) {
    console.error(
      '[ADMIN_TOKOVOUCHER_AUTO_SYNC_SAVE_FAILED]',
      error instanceof Error ? error.message : 'Unknown settings error',
    );
    return NextResponse.json(
      { error: 'AUTO_SYNC_SETTINGS_COULD_NOT_BE_SAVED' },
      { status: 503 },
    );
  }
}
