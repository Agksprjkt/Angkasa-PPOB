import 'server-only';

import { and, desc, eq, lte, or } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { getDatabase } from './db/client';
import { blogPosts } from './db/schema';
import { normalizeBlogInput, type BlogContentInput } from '@/lib/blog-content';

export type BlogPostInput = BlogContentInput;

export async function listBlogPosts(publicOnly = false) {
  const now = Date.now();
  return getDatabase().select().from(blogPosts).where(publicOnly
    ? or(eq(blogPosts.status, 'published'), and(eq(blogPosts.status, 'scheduled'), lte(blogPosts.scheduledAt, new Date(now))))
    : undefined).orderBy(desc(blogPosts.publishedAt), desc(blogPosts.updatedAt));
}

export async function getBlogPost(slug: string, publicOnly = false) {
  const rows = await getDatabase().select().from(blogPosts).where(publicOnly
    ? and(eq(blogPosts.slug, slug), or(eq(blogPosts.status, 'published'), and(eq(blogPosts.status, 'scheduled'), lte(blogPosts.scheduledAt, new Date()))))
    : eq(blogPosts.slug, slug)).limit(1);
  return rows[0] ?? null;
}

export async function saveBlogPost(input: BlogPostInput, authorId: string, id?: string) {
  const db = getDatabase();
  const values = normalizeBlogInput(input);
  const now = new Date();
  if (id) {
    const current = await db.select({ publishedAt: blogPosts.publishedAt }).from(blogPosts).where(eq(blogPosts.id, id)).limit(1).then((rows) => rows[0]);
    if (!current) return null;
    const [updated] = await db.update(blogPosts).set({ ...values, publishedAt: values.status === 'published' ? current.publishedAt ?? now : null, updatedAt: now }).where(eq(blogPosts.id, id)).returning();
    return updated ?? null;
  }
  const [created] = await db.insert(blogPosts).values({ ...values, id: randomUUID(), authorId, createdAt: now, updatedAt: now }).returning();
  return created;
}

export async function deleteBlogPost(id: string) {
  const [deleted] = await getDatabase().delete(blogPosts).where(eq(blogPosts.id, id)).returning({ id: blogPosts.id });
  return Boolean(deleted);
}
