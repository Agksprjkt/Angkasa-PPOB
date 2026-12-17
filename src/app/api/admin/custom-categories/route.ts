import { randomUUID } from 'node:crypto';
import { asc, eq } from 'drizzle-orm';
import { NextRequest, NextResponse } from 'next/server';
import { invalidateCatalog } from '@/lib/server/catalog-cache';
import { isAdministrator } from '@/lib/server/authorization';
import { getDatabase } from '@/lib/server/db/client';
import { customProductCategories, products } from '@/lib/server/db/schema';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  if (!(await isAdministrator(request.headers))) return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
  const categories = await getDatabase().select().from(customProductCategories).orderBy(asc(customProductCategories.name));
  return NextResponse.json({ categories });
}

export async function POST(request: NextRequest) {
  if (!(await isAdministrator(request.headers))) return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: 'INVALID_JSON' }, { status: 400 }); }
  const name = body && typeof body === 'object' && 'name' in body && typeof body.name === 'string' ? body.name.trim() : '';
  if (!name || name.length > 60) return NextResponse.json({ error: 'INVALID_CATEGORY' }, { status: 400 });
  const slug = name.toLocaleLowerCase('id-ID').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
  if (!slug) return NextResponse.json({ error: 'INVALID_CATEGORY' }, { status: 400 });
  try {
    const [category] = await getDatabase().insert(customProductCategories).values({ id: randomUUID(), slug, name }).returning();
    await invalidateCatalog();
    return NextResponse.json({ category }, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'CATEGORY_ALREADY_EXISTS' }, { status: 409 });
  }
}

export async function PATCH(request: NextRequest) {
  if (!(await isAdministrator(request.headers))) return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: 'INVALID_JSON' }, { status: 400 }); }
  if (!body || typeof body !== 'object' || !('productId' in body) || typeof body.productId !== 'string' || !('customCategoryId' in body) || (body.customCategoryId !== null && typeof body.customCategoryId !== 'string')) {
    return NextResponse.json({ error: 'INVALID_ASSIGNMENT' }, { status: 400 });
  }
  const [product] = await getDatabase().select().from(products).where(eq(products.id, body.productId)).limit(1);
  if (!product) return NextResponse.json({ error: 'PRODUCT_NOT_FOUND' }, { status: 404 });
  if (body.customCategoryId !== null) {
    const [category] = await getDatabase().select().from(customProductCategories).where(eq(customProductCategories.id, body.customCategoryId)).limit(1);
    if (!category) return NextResponse.json({ error: 'CATEGORY_NOT_FOUND' }, { status: 404 });
  }
  const [updated] = await getDatabase().update(products).set({ customCategoryId: body.customCategoryId, updatedAt: new Date() }).where(eq(products.id, product.id)).returning();
  await invalidateCatalog();
  return NextResponse.json({ product: updated });
}
export async function DELETE(request: NextRequest) {
  if (!(await isAdministrator(request.headers))) return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
  const id = request.nextUrl.searchParams.get('id');
  if (!id) return NextResponse.json({ error: 'CATEGORY_ID_REQUIRED' }, { status: 400 });
  const [category] = await getDatabase().select().from(customProductCategories).where(eq(customProductCategories.id, id)).limit(1);
  if (!category) return NextResponse.json({ error: 'CATEGORY_NOT_FOUND' }, { status: 404 });
  await getDatabase().delete(customProductCategories).where(eq(customProductCategories.id, id));
  await invalidateCatalog();
  return NextResponse.json({ deleted: true });
}

