import { NextRequest, NextResponse } from 'next/server';
import { getBlogPost } from '@/lib/server/blog';

export const dynamic = 'force-dynamic';

export async function GET(_request: NextRequest, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  try {
    const post = await getBlogPost(slug, true);
    return post
      ? NextResponse.json({ post }, { headers: { 'Cache-Control': 'public, max-age=60, s-maxage=300' } })
      : NextResponse.json({ error: 'BLOG_POST_NOT_FOUND' }, { status: 404 });
  } catch (error) {
    console.error('[BLOG_PUBLIC_POST_FAILED]', error);
    return NextResponse.json({ error: 'BLOG_UNAVAILABLE' }, { status: 503 });
  }
}
