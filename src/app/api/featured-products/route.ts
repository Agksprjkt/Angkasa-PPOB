import { NextResponse } from 'next/server';
import { asc, eq } from 'drizzle-orm';
import { getDatabase } from '@/lib/server/db/client';
import { featuredProducts } from '@/lib/server/db/schema';
import { getFeaturedMode, getSystemConfig } from '@/lib/server/system-config';

export const runtime = 'nodejs';

export async function GET() {
  try {
    // The mode travels with the rows so the storefront can tell "manual mode with
    // an empty list" apart from "no data"; `auto` never reads the table at all.
    const mode = getFeaturedMode();
    const rows = mode === 'auto' || mode === 'off'
      ? []
      : await getDatabase()
        .select({
          id: featuredProducts.id,
          category: featuredProducts.category,
          operator: featuredProducts.operator,
          sortOrder: featuredProducts.sortOrder,
        })
        .from(featuredProducts)
        .where(eq(featuredProducts.enabled, true))
        .orderBy(asc(featuredProducts.sortOrder), asc(featuredProducts.createdAt));
    return NextResponse.json(
      {
        featured: rows,
        mode,
        profitProductOperators: getSystemConfig().storefront.profitProductOperators,
      },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    console.error('[FEATURED_PRODUCTS_GET_FAILED]', error);
    return NextResponse.json({ error: 'FEATURED_UNAVAILABLE' }, { status: 503 });
  }
}
