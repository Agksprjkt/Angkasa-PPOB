import { NextRequest, NextResponse } from 'next/server';
import { isAdministrator } from '@/lib/server/authorization';
import { deleteUploadedImage, saveUploadedImage } from '@/lib/server/uploaded-image';

export const runtime = 'nodejs';

export async function DELETE(request: NextRequest) {
  if (!(await isAdministrator(request.headers))) return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
  const filename = request.nextUrl.searchParams.get('filename') ?? '';
  if (!/^[\da-f-]{36}\.(?:jpg|png|webp)$/i.test(filename)) return NextResponse.json({ error: 'IMAGE_NAME_INVALID' }, { status: 400 });
  try {
    const { getDatabase } = await import('@/lib/server/db/client');
    const { blogPosts } = await import('@/lib/server/db/schema');
    const { eq, like, or } = await import('drizzle-orm');
    const rows = await getDatabase().select({ id: blogPosts.id }).from(blogPosts).where(or(eq(blogPosts.coverFile, filename), like(blogPosts.content, `%/api/blog-assets/${filename}%`)));
    if (rows.length) return NextResponse.json({ error: 'IMAGE_IN_USE' }, { status: 409 });
    await deleteUploadedImage('blog', filename);
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('[BLOG_COVER_DELETE_FAILED]', error);
    return NextResponse.json({ error: 'IMAGE_DELETE_FAILED' }, { status: 503 });
  }
}

export async function POST(request: NextRequest) {
  if (!(await isAdministrator(request.headers))) return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
  const length = Number(request.headers.get('content-length') ?? 0);
  if (length > 5_100_000) return NextResponse.json({ error: 'IMAGE_SIZE_INVALID' }, { status: 413 });
  let form: FormData;
  try { form = await request.formData(); } catch { return NextResponse.json({ error: 'INVALID_FORM_DATA' }, { status: 400 }); }
  const file = form.get('file');
  if (!(file instanceof File)) return NextResponse.json({ error: 'IMAGE_TYPE_INVALID' }, { status: 400 });
  try {
    const saved = await saveUploadedImage(file, 'blog');
    return NextResponse.json({ filename: saved.filename, url: `/api/blog-assets/${encodeURIComponent(saved.filename)}` });
  } catch (error) {
    const code = error instanceof Error ? error.message : 'IMAGE_UPLOAD_FAILED';
    const status = code === 'IMAGE_SIZE_INVALID' ? 413 : code.startsWith('IMAGE_') ? 400 : 503;
    if (status === 503) console.error('[BLOG_COVER_UPLOAD_FAILED]', error);
    return NextResponse.json({ error: code }, { status });
  }
}
