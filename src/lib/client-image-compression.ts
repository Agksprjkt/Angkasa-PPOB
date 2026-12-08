export type ImageCompressionProfile = {
  maxWidth: number;
  maxHeight: number;
  maxBytes: number;
};

export type ImageCompressionResult = {
  file: File;
  originalBytes: number;
  uploadedBytes: number;
  status: 'compressed' | 'unchanged' | 'fallback';
};

export const imageCompressionProfiles = {
  storeLogo: { maxWidth: 1600, maxHeight: 1600, maxBytes: 1_000_000 },
  storeIcon: { maxWidth: 512, maxHeight: 512, maxBytes: 1_000_000 },
  storeFavicon: { maxWidth: 256, maxHeight: 256, maxBytes: 1_000_000 },
  storeOgImage: { maxWidth: 1200, maxHeight: 630, maxBytes: 2_000_000 },
  providerIcon: { maxWidth: 512, maxHeight: 512, maxBytes: 1_000_000 },
  providerCover: { maxWidth: 1920, maxHeight: 1080, maxBytes: 1_000_000 },
  promotionBanner: { maxWidth: 1920, maxHeight: 1080, maxBytes: 5_000_000 },
} satisfies Record<string, ImageCompressionProfile>;

const webpQuality = 0.9;
const minimumFileSizeToEncode = 256 * 1024;
const supportedImageTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);

function unchanged(file: File, status: ImageCompressionResult['status'] = 'unchanged'): ImageCompressionResult {
  return {
    file,
    originalBytes: file.size,
    uploadedBytes: file.size,
    status,
  };
}

async function isAnimatedImage(file: File) {
  if (file.type === 'image/webp') {
    const bytes = new Uint8Array(await file.slice(0, 21).arrayBuffer());
    const isExtendedWebp =
      bytes.length >= 21 &&
      bytes[12] === 0x56 &&
      bytes[13] === 0x50 &&
      bytes[14] === 0x38 &&
      bytes[15] === 0x58;
    return isExtendedWebp && (bytes[20] & 0x02) !== 0;
  }

  if (file.type !== 'image/png') return false;

  const bytes = new Uint8Array(await file.slice(0, 256 * 1024).arrayBuffer());
  const hasPngSignature =
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a;
  if (!hasPngSignature) return false;

  let offset = 8;
  while (offset + 8 <= bytes.length) {
    const chunkLength =
      bytes[offset] * 0x1000000 +
      bytes[offset + 1] * 0x10000 +
      bytes[offset + 2] * 0x100 +
      bytes[offset + 3];
    const chunkType = String.fromCharCode(
      bytes[offset + 4],
      bytes[offset + 5],
      bytes[offset + 6],
      bytes[offset + 7],
    );
    if (chunkType === 'acTL') return true;
    if (chunkType === 'IDAT') return false;

    const nextOffset = offset + 12 + chunkLength;
    if (nextOffset > bytes.length) return true;
    offset = nextOffset;
  }
  return false;
}

function encodeWebp(canvas: HTMLCanvasElement) {
  return new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, 'image/webp', webpQuality);
  });
}

export async function compressImageForUpload(
  file: File,
  profile: ImageCompressionProfile,
): Promise<ImageCompressionResult> {
  if (!supportedImageTypes.has(file.type)) return unchanged(file, 'fallback');
  if (
    typeof createImageBitmap !== 'function' ||
    typeof document === 'undefined'
  ) {
    return unchanged(file, 'fallback');
  }

  let animated: boolean;
  try {
    animated = await isAnimatedImage(file);
  } catch {
    return unchanged(file, 'fallback');
  }
  if (animated) return unchanged(file, 'fallback');

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return unchanged(file, 'fallback');
  }

  let canvas: HTMLCanvasElement | null = null;
  try {
    const scale = Math.min(
      1,
      profile.maxWidth / bitmap.width,
      profile.maxHeight / bitmap.height,
    );
    const needsResize = scale < 1;
    if (!needsResize && file.size <= minimumFileSizeToEncode) {
      return unchanged(file);
    }

    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d', { alpha: true });
    if (!context) return unchanged(file, 'fallback');

    context.imageSmoothingQuality = 'high';
    context.drawImage(bitmap, 0, 0, width, height);
    const blob = await encodeWebp(canvas);
    if (!blob || blob.type !== 'image/webp') return unchanged(file, 'fallback');
    if (blob.size >= file.size) return unchanged(file);

    const nameWithoutExtension = file.name.replace(/\.[^.]+$/, '') || 'image';
    const compressedFile = new File(
      [blob],
      `${nameWithoutExtension}.webp`,
      { type: 'image/webp', lastModified: file.lastModified },
    );
    return {
      file: compressedFile,
      originalBytes: file.size,
      uploadedBytes: compressedFile.size,
      status: 'compressed',
    };
  } catch {
    return unchanged(file, 'fallback');
  } finally {
    bitmap.close();
    if (canvas) {
      canvas.width = 0;
      canvas.height = 0;
    }
  }
}

export function formatImageSize(bytes: number) {
  if (bytes < 1000) return `${bytes} B`;
  if (bytes < 1_000_000) return `${(bytes / 1000).toFixed(1)} KB`;
  return `${(bytes / 1_000_000).toFixed(1)} MB`;
}
