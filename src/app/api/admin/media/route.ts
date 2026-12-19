import { randomUUID } from 'node:crypto';
import { asc, eq } from 'drizzle-orm';
import { NextRequest, NextResponse } from 'next/server';
import { isAdministrator } from '@/lib/server/authorization';
import { getDatabase } from '@/lib/server/db/client';
import { paymentMethods, promotionalBanners, productProviderSettings, storeSettings, users } from '@/lib/server/db/schema';
import { deleteUploadedImage, listUploadedImages, readUploadedImage, saveUploadedImage } from '@/lib/server/uploaded-image';
import { getProviderAssetFilename } from '@/lib/provider-assets';
import { parseMediaId } from '@/lib/media-manager';
import { getStoreSettings } from '@/lib/server/store-settings';
import { invalidateCatalog } from '@/lib/server/catalog-cache';

export const runtime = 'nodejs';

type Media = { id: string; url: string; name: string; category: string; usedBy: string; canDelete: boolean; canReplace: boolean };
const providerPrefix = '/api/product-provider-assets/';
const storePrefix = '/api/store-assets/';
const promoPrefix = '/api/promotion-assets/';
const paymentPrefix = '/api/payment-assets/';
const previewFolders = ['agent-receipts', 'payment-methods'] as const;
const replaceFolders = ['product-providers', 'promotions', 'payment-methods', 'store-profile'] as const;
const deleteFolders = [...replaceFolders, 'agent-receipts'] as const;

async function inventory(): Promise<Media[]> {
  const db = getDatabase();
  const [providers, banners, methods, agents, settings, providerFiles, promoFiles, paymentFiles, receiptFiles, storeFiles] = await Promise.all([
    db.select({ category: productProviderSettings.category, operator: productProviderSettings.operator, iconUrl: productProviderSettings.iconUrl, coverUrl: productProviderSettings.coverUrl }).from(productProviderSettings),
    db.select({ title: promotionalBanners.title, imageUrl: promotionalBanners.imageUrl }).from(promotionalBanners).orderBy(asc(promotionalBanners.title)),
    db.select({ id: paymentMethods.id, label: paymentMethods.label, qrImageFile: paymentMethods.qrImageFile }).from(paymentMethods),
    db.select({ id: users.id, name: users.name, receiptLogoFile: users.receiptLogoFile }).from(users),
    getStoreSettings(),
    listUploadedImages('product-providers'),
    listUploadedImages('promotions'),
    listUploadedImages('payment-methods'),
    listUploadedImages('agent-receipts'),
    listUploadedImages('store-profile'),
  ]);
  const media: Media[] = [];
  for (const asset of providerFiles) {
    const image = await readUploadedImage('product-providers', asset.filename);
    if (!image) continue;
    const url = `${providerPrefix}${encodeURIComponent(asset.filename)}`;
    const uses = providers.flatMap((provider) => [
      provider.iconUrl === url ? `${provider.category} / ${provider.operator} (ikon)` : null,
      provider.coverUrl === url ? `${provider.category} / ${provider.operator} (sampul)` : null,
    ]).filter((value): value is string => Boolean(value));
    media.push({ id: `product-providers:${asset.filename}`, url, name: asset.filename, category: 'Produk & provider', usedBy: uses.join(', ') || 'Tidak digunakan', canDelete: uses.length === 0, canReplace: true });
  }
  for (const asset of promoFiles) {
    const image = await readUploadedImage('promotions', asset.filename);
    if (!image) continue;
    const url = `${promoPrefix}${encodeURIComponent(asset.filename)}`;
    const uses = banners.filter((banner) => banner.imageUrl === url).map((banner) => banner.title || 'Banner tanpa judul');
    media.push({ id: `promotions:${asset.filename}`, url, name: asset.filename, category: 'Promosi', usedBy: uses.join(', ') || 'Tidak digunakan', canDelete: uses.length === 0, canReplace: true });
  }
  for (const asset of paymentFiles) {
    const uses = methods.filter((method) => method.qrImageFile === asset.filename).map((method) => method.label);
    const image = await readUploadedImage('payment-methods', asset.filename);
    if (!image) continue;
    media.push({ id: `payment-methods:${asset.filename}`, url: `/api/admin/media?preview=${encodeURIComponent(`payment-methods:${asset.filename}`)}`, name: asset.filename, category: 'Pembayaran', usedBy: uses.join(', ') || 'Tidak digunakan', canDelete: uses.length === 0, canReplace: true });
  }
  for (const asset of receiptFiles) {
    const image = await readUploadedImage('agent-receipts', asset.filename);
    if (!image) continue;
    const uses = agents.filter((agent) => agent.receiptLogoFile === asset.filename).map((agent) => agent.name);
    media.push({ id: `agent-receipts:${asset.filename}`, url: `/api/admin/media?preview=${encodeURIComponent(`agent-receipts:${asset.filename}`)}`, name: asset.filename, category: 'Logo struk member', usedBy: uses.join(', ') || 'Tidak digunakan', canDelete: false, canReplace: false });
  }
  const storeLabels = { logoFile: 'Logo toko', iconFile: 'Ikon aplikasi', faviconFile: 'Favicon', ogImageFile: 'Gambar sosial' } as const;
  const storeFilesByName = new Map(storeFiles.map((asset) => [asset.filename, asset]));
  for (const asset of storeFiles) {
    const usedBy = (Object.keys(storeLabels) as (keyof typeof storeLabels)[])
      .filter((key) => settings[key] === asset.filename)
      .map((key) => storeLabels[key]);
    const image = await readUploadedImage('store-profile', asset.filename);
    if (!image) continue;
    media.push({ id: `store-profile:${asset.filename}`, url: `${storePrefix}${encodeURIComponent(asset.filename)}`, name: asset.filename, category: 'Profil toko', usedBy: usedBy.join(', ') || 'Tidak digunakan', canDelete: usedBy.length === 0, canReplace: usedBy.length > 0 });
  }
  for (const key of Object.keys(storeLabels) as (keyof typeof storeLabels)[]) {
    const filename = settings[key];
    if (filename && !storeFilesByName.has(filename)) media.push({ id: `store-profile:${filename}`, url: `${storePrefix}${encodeURIComponent(filename)}`, name: filename, category: 'Profil toko', usedBy: storeLabels[key], canDelete: false, canReplace: false });
  }
  return media.sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
}

export async function GET(request: NextRequest) {
  if (!(await isAdministrator(request.headers))) return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
  try {
  const previewId = request.nextUrl.searchParams.get('preview');
  if (previewId) {
    const parsed = parseMediaId(previewId, previewFolders);
    if (!parsed) return NextResponse.json({ error: 'INVALID_MEDIA' }, { status: 400 });
    const image = await readUploadedImage(parsed.folder, parsed.filename);
    if (!image) return NextResponse.json({ error: 'MEDIA_NOT_FOUND' }, { status: 404 });
    return new NextResponse(new Uint8Array(image.bytes), { headers: { 'Content-Type': image.mimeType, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' } });
  }
    return NextResponse.json({ media: await inventory() }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('[ADMIN_MEDIA_LIST_FAILED]', error);
    return NextResponse.json({ error: 'MEDIA_LIST_FAILED' }, { status: 503 });
  }
}

export async function PATCH(request: NextRequest) {
  if (!(await isAdministrator(request.headers))) return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
  let form: FormData;
  try { form = await request.formData(); } catch { return NextResponse.json({ error: 'INVALID_FORM_DATA' }, { status: 400 }); }
  const id = form.get('id');
  const file = form.get('file');
  if (typeof id !== 'string' || !(file instanceof File) || file.size > 5_000_000) return NextResponse.json({ error: 'INVALID_MEDIA' }, { status: 400 });
  const parsed = parseMediaId(typeof id === 'string' ? id : '', replaceFolders);
  if (!parsed) return NextResponse.json({ error: 'INVALID_MEDIA' }, { status: 400 });
  const { folder, filename } = parsed;
  try {
    const item = (await inventory()).find((entry) => entry.id === id);
    if (!item) return NextResponse.json({ error: 'MEDIA_NOT_FOUND' }, { status: 404 });
    if (folder === 'store-profile') {
      const settings = await getStoreSettings();
      const fields = (['logoFile', 'iconFile', 'faviconFile', 'ogImageFile'] as const).filter((key) => settings[key] === filename);
      if (!fields.length) return NextResponse.json({ error: 'MEDIA_NOT_REPLACEABLE' }, { status: 400 });
      const { filename: nextFilename } = await saveUploadedImage(file, folder, randomUUID());
      await getDatabase().update(storeSettings).set({ ...Object.fromEntries(fields.map((key) => [key, nextFilename])), updatedAt: new Date() }).where(eq(storeSettings.id, 'default'));
      await deleteUploadedImage(folder, filename);
      return NextResponse.json({ ok: true, url: `${storePrefix}${encodeURIComponent(nextFilename)}` });
    }
    if (!['product-providers', 'promotions', 'payment-methods'].includes(folder) || (folder === 'product-providers' && !getProviderAssetFilename(item.url)) || (folder === 'promotions' && !item.url.startsWith(promoPrefix))) return NextResponse.json({ error: 'MEDIA_NOT_REPLACEABLE' }, { status: 400 });
    const { filename: nextFilename } = await saveUploadedImage(file, folder, randomUUID());
    const nextUrl = folder === 'promotions' ? `${promoPrefix}${encodeURIComponent(nextFilename)}` : folder === 'product-providers' ? `${providerPrefix}${encodeURIComponent(nextFilename)}` : `${paymentPrefix}${encodeURIComponent(nextFilename)}`;
    const db = getDatabase();
    if (folder === 'promotions') {
      const rows = await db.select({ id: promotionalBanners.id }).from(promotionalBanners).where(eq(promotionalBanners.imageUrl, item.url));
      for (const row of rows) await db.update(promotionalBanners).set({ imageUrl: nextUrl, updatedAt: new Date() }).where(eq(promotionalBanners.id, row.id));
    } else {
      const rows = await db.select({ id: productProviderSettings.id }).from(productProviderSettings).where(eq(productProviderSettings.iconUrl, item.url));
      const covers = await db.select({ id: productProviderSettings.id }).from(productProviderSettings).where(eq(productProviderSettings.coverUrl, item.url));
      for (const row of rows) await db.update(productProviderSettings).set({ iconUrl: nextUrl, updatedAt: new Date() }).where(eq(productProviderSettings.id, row.id));
      for (const row of covers) await db.update(productProviderSettings).set({ coverUrl: nextUrl, updatedAt: new Date() }).where(eq(productProviderSettings.id, row.id));
      await invalidateCatalog();
    }
    if (folder === 'payment-methods') {
      const rows = await db.select({ id: paymentMethods.id }).from(paymentMethods).where(eq(paymentMethods.qrImageFile, filename));
      for (const row of rows) await db.update(paymentMethods).set({ qrImageFile: nextFilename, updatedAt: new Date() }).where(eq(paymentMethods.id, row.id));
    }
    await deleteUploadedImage(folder, filename);
    return NextResponse.json({ ok: true, url: nextUrl });
  } catch (error) {
    const code = error instanceof Error ? error.message : 'MEDIA_REPLACE_FAILED';
    const status = code.startsWith('IMAGE_') ? (code === 'IMAGE_SIZE_INVALID' ? 413 : 400) : 503;
    if (status === 503) console.error('[ADMIN_MEDIA_REPLACE_FAILED]', code);
    return NextResponse.json({ error: code }, { status });
  }
}

export async function DELETE(request: NextRequest) {
  if (!(await isAdministrator(request.headers))) return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
  const parsed = parseMediaId(request.nextUrl.searchParams.get('id') ?? '', deleteFolders);
  if (!parsed) return NextResponse.json({ error: 'INVALID_MEDIA' }, { status: 400 });
  const { folder, filename } = parsed;
  try {
    const item = (await inventory()).find((entry) => entry.id === `${folder}:${filename}`);
    if (!item) return NextResponse.json({ error: 'MEDIA_NOT_FOUND' }, { status: 404 });
    if (!item.canDelete) return NextResponse.json({ error: 'MEDIA_IN_USE' }, { status: 409 });
    await deleteUploadedImage(folder, filename);
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('[ADMIN_MEDIA_DELETE_FAILED]', error);
    return NextResponse.json({ error: 'MEDIA_DELETE_FAILED' }, { status: 503 });
  }
}
