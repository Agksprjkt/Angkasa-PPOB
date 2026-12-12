import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { NextRequest, NextResponse } from 'next/server';
import { getAuth } from '@/lib/server/auth';
import { getDatabase } from '@/lib/server/db/client';
import { users } from '@/lib/server/db/schema';
import {
  deleteUploadedImage,
  readUploadedImage,
  saveUploadedImage,
} from '@/lib/server/uploaded-image';

export const runtime = 'nodejs';

const maxLogoBytes = 1_000_000;
const logoFolder = 'agent-receipts';

async function getAgent(request: NextRequest) {
  const session = await getAuth().api.getSession({ headers: request.headers });
  if (!session) {
    return { response: NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 }) };
  }
  if (session.user.role !== 'agent') {
    return { response: NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 }) };
  }
  return { userId: session.user.id };
}

async function getLogoFile(userId: string) {
  const [user] = await getDatabase()
    .select({ receiptLogoFile: users.receiptLogoFile })
    .from(users)
    .where(eq(users.id, userId));
  return user?.receiptLogoFile ?? null;
}

export async function GET(request: NextRequest) {
  const access = await getAgent(request);
  if (access.response) return access.response;

  try {
    const filename = await getLogoFile(access.userId);
    if (!filename) return NextResponse.json({ error: 'LOGO_NOT_FOUND' }, { status: 404 });
    const image = await readUploadedImage(logoFolder, filename);
    if (!image) return NextResponse.json({ error: 'LOGO_NOT_FOUND' }, { status: 404 });
    return new NextResponse(new Uint8Array(image.bytes), {
      headers: {
        'Content-Type': image.mimeType,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error) {
    console.error(
      '[AGENT_RECEIPT_LOGO_GET_FAILED]',
      error instanceof Error ? error.message : 'Unknown storage error',
    );
    return NextResponse.json({ error: 'RECEIPT_LOGO_UNAVAILABLE' }, { status: 503 });
  }
}

export async function POST(request: NextRequest) {
  const access = await getAgent(request);
  if (access.response) return access.response;
  if (Number(request.headers.get('content-length') ?? 0) > 2 * 1024 * 1024) {
    return NextResponse.json({ error: 'REQUEST_TOO_LARGE' }, { status: 413 });
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: 'INVALID_FORM_DATA' }, { status: 400 });
  }
  const file = form.get('file');
  if (!(file instanceof File)) {
    return NextResponse.json({ error: 'LOGO_REQUIRED' }, { status: 400 });
  }
  if (file.size > maxLogoBytes) {
    return NextResponse.json({ error: 'LOGO_TOO_LARGE' }, { status: 413 });
  }

  let filename: string | null = null;
  let previousFilename: string | null = null;
  try {
    previousFilename = await getLogoFile(access.userId);
    ({ filename } = await saveUploadedImage(file, logoFolder, randomUUID()));
    await getDatabase()
      .update(users)
      .set({ receiptLogoFile: filename, updatedAt: new Date() })
      .where(eq(users.id, access.userId));
  } catch (error) {
    if (filename) {
      try {
        await deleteUploadedImage(logoFolder, filename);
      } catch (cleanupError) {
        console.error(
          '[AGENT_RECEIPT_LOGO_CLEANUP_FAILED]',
          cleanupError instanceof Error ? cleanupError.message : 'Unknown storage error',
        );
      }
    }
    const code = error instanceof Error ? error.message : 'RECEIPT_LOGO_UPLOAD_FAILED';
    const status = code === 'IMAGE_SIZE_INVALID' ? 413 : code.startsWith('IMAGE_') ? 400 : 503;
    if (status === 503) console.error('[AGENT_RECEIPT_LOGO_UPLOAD_FAILED]', code);
    return NextResponse.json({ error: code }, { status });
  }

  if (previousFilename && previousFilename !== filename) {
    try {
      await deleteUploadedImage(logoFolder, previousFilename);
    } catch (error) {
      console.error(
        '[AGENT_RECEIPT_LOGO_OLD_FILE_DELETE_FAILED]',
        error instanceof Error ? error.message : 'Unknown storage error',
      );
    }
  }
  return NextResponse.json(
    { logoUrl: '/api/agent/receipt-settings/logo' },
    { headers: { 'Cache-Control': 'private, no-store' } },
  );
}

export async function DELETE(request: NextRequest) {
  const access = await getAgent(request);
  if (access.response) return access.response;

  try {
    const filename = await getLogoFile(access.userId);
    await getDatabase()
      .update(users)
      .set({ receiptLogoFile: null, updatedAt: new Date() })
      .where(eq(users.id, access.userId));

    if (filename) {
      try {
        await deleteUploadedImage(logoFolder, filename);
      } catch (error) {
        console.error(
          '[AGENT_RECEIPT_LOGO_DELETE_FAILED]',
          error instanceof Error ? error.message : 'Unknown storage error',
        );
      }
    }
    return NextResponse.json(
      { logoUrl: null },
      { headers: { 'Cache-Control': 'private, no-store' } },
    );
  } catch (error) {
    console.error(
      '[AGENT_RECEIPT_LOGO_DELETE_FAILED]',
      error instanceof Error ? error.message : 'Unknown database error',
    );
    return NextResponse.json({ error: 'RECEIPT_LOGO_DELETE_FAILED' }, { status: 503 });
  }
}
