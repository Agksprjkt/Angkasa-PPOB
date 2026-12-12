import { eq } from 'drizzle-orm';
import { NextRequest, NextResponse } from 'next/server';
import { getAuth } from '@/lib/server/auth';
import { getDatabase } from '@/lib/server/db/client';
import { users } from '@/lib/server/db/schema';
import { getStoreSettings } from '@/lib/server/store-settings';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  try {
    const session = await getAuth().api.getSession({ headers: request.headers });
    const store = await getStoreSettings();

    if (session?.user.role === 'agent') {
      const [user] = await getDatabase()
        .select({
          name: users.name,
          receiptStoreName: users.receiptStoreName,
          receiptLogoFile: users.receiptLogoFile,
        })
        .from(users)
        .where(eq(users.id, session.user.id));

      if (!user) return NextResponse.json({ error: 'USER_NOT_FOUND' }, { status: 404 });
      return NextResponse.json(
        {
          storeName: user.receiptStoreName ?? user.name,
          supportPhone: store.supportPhone,
          logoUrl: user.receiptLogoFile ? '/api/agent/receipt-settings/logo' : null,
        },
        { headers: { 'Cache-Control': 'private, no-store' } },
      );
    }

    return NextResponse.json(
      {
        storeName: store.storeName,
        supportPhone: store.supportPhone,
        logoUrl: store.logoFile ? `/api/store-assets/${encodeURIComponent(store.logoFile)}` : null,
      },
      { headers: { 'Cache-Control': 'private, no-store' } },
    );
  } catch (error) {
    console.error(
      '[RECEIPT_IDENTITY_GET_FAILED]',
      error instanceof Error ? error.message : 'Unknown database error',
    );
    return NextResponse.json({ error: 'RECEIPT_IDENTITY_UNAVAILABLE' }, { status: 503 });
  }
}
