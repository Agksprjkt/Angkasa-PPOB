import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import Header from '@/components/Header';
import { getBlogPost } from '@/lib/server/blog';
import { sanitizeBlogHtml } from '@/lib/blog-content';

export const dynamic = 'force-dynamic';
type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const post = await getBlogPost(slug, true);
  if (!post) return { title: 'Artikel tidak ditemukan' };
  const title = post.seoTitle || post.title;
  return { title, description: post.seoDescription || post.excerpt, alternates: { canonical: `/blog/${encodeURIComponent(post.slug)}` }, openGraph: { type: 'article', title, description: post.seoDescription || post.excerpt, publishedTime: new Date(post.publishedAt ?? post.scheduledAt ?? post.updatedAt).toISOString(), images: post.coverFile ? [{ url: `/api/blog-assets/${encodeURIComponent(post.coverFile)}`, alt: post.coverAlt }] : undefined } };
}

export default async function BlogPostPage({ params }: Props) {
  const { slug } = await params;
  const post = await getBlogPost(slug, true);
  if (!post) notFound();
  return <><Header /><main className="mx-auto max-w-3xl px-4 py-10 sm:px-6"><nav aria-label="Breadcrumb" className="mb-7 text-sm text-slate-500"><Link href="/blog" className="font-medium text-blue-700 hover:underline">Blog</Link><span aria-hidden="true"> / </span><span>{post.title}</span></nav><article><header><div className="flex flex-wrap gap-2">{(JSON.parse(post.categories || '[]') as string[]).map((category) => <span key={category} className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-800">{category}</span>)}</div><h1 className="mt-4 text-3xl font-bold leading-tight tracking-tight text-slate-950 sm:text-5xl">{post.title}</h1>{post.excerpt && <p className="mt-4 text-lg leading-7 text-slate-600">{post.excerpt}</p>}<time className="mt-4 block text-sm text-slate-500" dateTime={new Date(post.publishedAt ?? post.scheduledAt ?? post.updatedAt).toISOString()}>{new Date(post.publishedAt ?? post.scheduledAt ?? post.updatedAt).toLocaleDateString('id-ID', { dateStyle: 'long' })}</time>{post.coverFile && <img src={`/api/blog-assets/${encodeURIComponent(post.coverFile)}`} alt={post.coverAlt} className="mt-8 max-h-[520px] w-full rounded-2xl object-cover" />}</header><div className="blog-content mt-9" dangerouslySetInnerHTML={{ __html: sanitizeBlogHtml(post.content) }} /><footer className="mt-10 border-t border-slate-200 pt-5"><div className="flex flex-wrap gap-2">{(JSON.parse(post.tags || '[]') as string[]).map((tag) => <span key={tag} className="rounded-full bg-slate-100 px-3 py-1 text-xs text-slate-700">#{tag}</span>)}</div><Link href="/blog" className="mt-6 inline-flex font-semibold text-blue-700 hover:underline">Kembali ke semua artikel</Link></footer></article></main></>;
}
