import Link from 'next/link';
import type { Metadata } from 'next';
import { listBlogPosts } from '@/lib/server/blog';
import Header from '@/components/Header';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Blog & Tutorial', description: 'Tutorial, panduan, dan kabar terbaru Angkasa Pay.', alternates: { canonical: '/blog' } };

export default async function BlogPage() {
  const posts = await listBlogPosts(true);
  return <><Header /><main className="mx-auto min-h-[70vh] max-w-6xl px-4 py-10 sm:px-6 lg:px-8"><header className="mb-10 max-w-2xl"><p className="text-xs font-bold uppercase tracking-[0.2em] text-blue-700">Panduan Angkasa Pay</p><h1 className="mt-2 text-4xl font-bold tracking-tight text-slate-950">Blog & tutorial</h1><p className="mt-3 text-lg text-slate-600">Cara praktis, informasi layanan, dan campaign terbaru.</p></header>{posts.length ? <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{posts.map((post) => <article key={post.id} className="group relative overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-lg">{post.coverFile && <img src={`/api/blog-assets/${encodeURIComponent(post.coverFile)}`} alt={post.coverAlt} className="aspect-[16/10] w-full object-cover" />}<div className="p-5">{post.categories && <p className="text-xs font-bold uppercase tracking-wide text-blue-700">{(JSON.parse(post.categories) as string[]).join(' · ')}</p>}<h2 className="mt-2 text-xl font-bold leading-snug text-slate-950"><Link href={`/blog/${encodeURIComponent(post.slug)}`} className="after:absolute after:inset-0">{post.title}</Link></h2><p className="mt-2 line-clamp-3 text-sm leading-6 text-slate-600">{post.excerpt}</p><time className="mt-4 block text-xs text-slate-500" dateTime={new Date(post.publishedAt ?? post.scheduledAt ?? post.updatedAt).toISOString()}>{new Date(post.publishedAt ?? post.scheduledAt ?? post.updatedAt).toLocaleDateString('id-ID', { dateStyle: 'long' })}</time></div></article>)}</div> : <div className="rounded-2xl border border-dashed border-slate-300 p-10 text-center text-slate-600">Belum ada artikel diterbitkan.</div>}</main></>;
}
