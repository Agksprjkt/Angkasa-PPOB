import { NextResponse } from 'next/server';
import { listBlogPosts } from '@/lib/server/blog';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const posts = await listBlogPosts(true);
    return NextResponse.json({ posts }, { headers: { 'Cache-Control': 'public, max-age=60, s-maxage=300' } });
  } catch (error) {
    console.error('[BLOG_PUBLIC_LIST_FAILED]', error);
    return NextResponse.json({ error: 'BLOG_UNAVAILABLE' }, { status: 503 });
  }
}
