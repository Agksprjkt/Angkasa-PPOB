import { NextRequest, NextResponse } from 'next/server';
import { getAuth } from '@/lib/server/auth';
import { isAdministrator } from '@/lib/server/authorization';
import { deleteBlogPost, listBlogPosts, saveBlogPost, type BlogPostInput } from '@/lib/server/blog';
import { normalizeBlogInput } from '@/lib/blog-content';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  if (!(await isAdministrator(request.headers))) return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
  try { return NextResponse.json({ posts: await listBlogPosts() }, { headers: { 'Cache-Control': 'no-store' } }); }
  catch (error) { console.error('[ADMIN_BLOG_LIST_FAILED]', error); return NextResponse.json({ error: 'BLOG_UNAVAILABLE' }, { status: 503 }); }
}

export async function POST(request: NextRequest) {
  const session = await getAuth().api.getSession({ headers: request.headers });
  if (session?.user.role !== 'admin') return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
  if (Number(request.headers.get('content-length') ?? 0) > 520_000) return NextResponse.json({ error: 'REQUEST_TOO_LARGE' }, { status: 413 });
  let payload: unknown;
  try { payload = await request.json(); } catch { return NextResponse.json({ error: 'INVALID_JSON' }, { status: 400 }); }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return NextResponse.json({ error: 'INVALID_BLOG_POST' }, { status: 400 });
  try {
    normalizeBlogInput(payload as BlogPostInput);
    const post = await saveBlogPost(payload as BlogPostInput, session.user.id);
    return NextResponse.json({ post }, { status: 201 });
  } catch (error) {
    const code = error instanceof Error ? error.message : 'BLOG_SAVE_FAILED';
    if (code.startsWith('INVALID_')) return NextResponse.json({ error: code }, { status: 400 });
    if (code.includes('unique') || code.includes('UNIQUE')) return NextResponse.json({ error: 'BLOG_SLUG_CONFLICT' }, { status: 409 });
    if (code.includes('unique') || code.includes('UNIQUE')) return NextResponse.json({ error: 'BLOG_SLUG_CONFLICT' }, { status: 409 });
    console.error('[ADMIN_BLOG_CREATE_FAILED]', error);
    return NextResponse.json({ error: 'BLOG_SAVE_FAILED' }, { status: 503 });
  }
}

export async function PUT(request: NextRequest) {
  const session = await getAuth().api.getSession({ headers: request.headers });
  if (session?.user.role !== 'admin') return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
  let payload: unknown;
  try { payload = await request.json(); } catch { return NextResponse.json({ error: 'INVALID_JSON' }, { status: 400 }); }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload) || typeof (payload as { id?: unknown }).id !== 'string') return NextResponse.json({ error: 'INVALID_BLOG_POST' }, { status: 400 });
  try {
    const { id, ...input } = payload as BlogPostInput & { id: string };
    normalizeBlogInput(input);
    const post = await saveBlogPost(input, session.user.id, id);
    return post ? NextResponse.json({ post }) : NextResponse.json({ error: 'BLOG_POST_NOT_FOUND' }, { status: 404 });
  } catch (error) {
    const code = error instanceof Error ? error.message : 'BLOG_SAVE_FAILED';
    if (code.startsWith('INVALID_')) return NextResponse.json({ error: code }, { status: 400 });
    if (code.includes('unique') || code.includes('UNIQUE')) return NextResponse.json({ error: 'BLOG_SLUG_CONFLICT' }, { status: 409 });
    console.error('[ADMIN_BLOG_UPDATE_FAILED]', error);
    return NextResponse.json({ error: 'BLOG_SAVE_FAILED' }, { status: 503 });
  }
}

export async function DELETE(request: NextRequest) {
  if (!(await isAdministrator(request.headers))) return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
  const id = request.nextUrl.searchParams.get('id');
  if (!id || id.length > 64) return NextResponse.json({ error: 'INVALID_BLOG_POST' }, { status: 400 });
  try { return await deleteBlogPost(id) ? NextResponse.json({ ok: true }) : NextResponse.json({ error: 'BLOG_POST_NOT_FOUND' }, { status: 404 }); }
  catch (error) { console.error('[ADMIN_BLOG_DELETE_FAILED]', error); return NextResponse.json({ error: 'BLOG_DELETE_FAILED' }, { status: 503 }); }
}
