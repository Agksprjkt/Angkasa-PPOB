import type { MetadataRoute } from 'next';
import { asc, eq } from 'drizzle-orm';
import { getDatabase } from '@/lib/server/db/client';
import { products } from '@/lib/server/db/schema';
import { listBlogPosts } from '@/lib/server/blog';
import { getAuthSettings } from '@/lib/server/system-config';

export const dynamic = 'force-dynamic';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = getAuthSettings().baseUrl;
  const activeProducts = await getDatabase()
    .select({ category: products.category, operator: products.operator })
    .from(products)
    .where(eq(products.status, 'active'))
    .orderBy(asc(products.category), asc(products.operator));
  const providerPaths = new Set(
    activeProducts.map(({ category, operator }) =>
      `/checkout/${encodeURIComponent(category)}/${encodeURIComponent(operator)}`,
    ),
  );
  const staticPaths = [
    '/',
    '/produk',
    '/produk/pulsa',
    '/produk/data',
    '/produk/voucher',
    '/produk/ewallet',
    '/produk/game',
    '/produk/pln',
    '/produk/tagihan',
    '/promo',
    '/blog',
    '/bantuan',
    '/kontak',
    '/legal',
  ];
  const blogPosts = await listBlogPosts(true);
  return [
    ...staticPaths.map((path) => ({
      url: new URL(path, baseUrl).toString(),
      changeFrequency: (path === '/' || path === '/promo' ? 'daily' : 'monthly') as
        | 'daily'
        | 'monthly',
      priority: path === '/' ? 1 : 0.6,
    })),
    ...[...providerPaths].map((path) => ({
      url: new URL(path, baseUrl).toString(),
      changeFrequency: 'daily' as const,
      priority: 0.7,
    })),
    { url: new URL('/blog', baseUrl).toString(), changeFrequency: 'daily' as const, priority: 0.7 },
    ...blogPosts.map((post) => ({
      url: new URL(`/blog/${encodeURIComponent(post.slug)}`, baseUrl).toString(),
      lastModified: new Date(post.publishedAt ?? post.scheduledAt ?? post.updatedAt),
      changeFrequency: 'monthly' as const,
      priority: 0.6,
    })),
  ];
}
