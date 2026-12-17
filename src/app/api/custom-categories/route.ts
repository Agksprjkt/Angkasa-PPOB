import { asc } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { getDatabase } from '@/lib/server/db/client';
import { customProductCategories } from '@/lib/server/db/schema';

export const runtime = 'nodejs';

export async function GET() {
  try {
    const categories = await getDatabase().select().from(customProductCategories).orderBy(asc(customProductCategories.name));
    return NextResponse.json({ categories });
  } catch {
    return NextResponse.json({ error: 'CUSTOM_CATEGORIES_UNAVAILABLE' }, { status: 503 });
  }
}
