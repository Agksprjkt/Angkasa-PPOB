import assert from 'node:assert/strict';
import test from 'node:test';

import { compressImageForUpload } from '../src/lib/client-image-compression.ts';
import { getValidatedImageExtension } from '../src/lib/image-validation.ts';

const profile = { maxWidth: 1000, maxHeight: 1000, maxBytes: 1_000_000 };
const staticPngHeader = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52,
  0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0,
  0, 0, 0, 0,
  0, 0, 0, 0, 0x49, 0x44, 0x41, 0x54,
]);

function createPngFile(name, size) {
  return new File([
    staticPngHeader,
    new Uint8Array(Math.max(0, size - staticPngHeader.length)),
  ], name, { type: 'image/png' });
}

function createWebpBlob(size) {
  const bytes = new Uint8Array(size);
  bytes.set([0x52, 0x49, 0x46, 0x46], 0);
  bytes.set([0x57, 0x45, 0x42, 0x50], 8);
  return new Blob([bytes], { type: 'image/webp' });
}

function stubBrowser(t, { width, height, output }) {
  const previousCreateImageBitmap = globalThis.createImageBitmap;
  const previousDocument = globalThis.document;
  let canvas;
  let drawnSize;
  let contextOptions;

  globalThis.createImageBitmap = async () => ({
    width,
    height,
    close() {},
  });
  globalThis.document = {
    createElement() {
      canvas = {
        width: 0,
        height: 0,
        getContext(_type, options) {
          contextOptions = options;
          return {
            imageSmoothingQuality: 'low',
            drawImage(_bitmap, _x, _y, drawWidth, drawHeight) {
              drawnSize = [drawWidth, drawHeight];
            },
          };
        },
        toBlob(callback) {
          callback(output);
        },
      };
      return canvas;
    },
  };

  t.after(() => {
    if (previousCreateImageBitmap === undefined) {
      delete globalThis.createImageBitmap;
    } else {
      globalThis.createImageBitmap = previousCreateImageBitmap;
    }
    if (previousDocument === undefined) {
      delete globalThis.document;
    } else {
      globalThis.document = previousDocument;
    }
  });

  return () => ({ canvas, drawnSize, contextOptions });
}

test('resizes oversized images and uses a smaller WebP with a matching extension', async (t) => {
  const getBrowserState = stubBrowser(t, {
    width: 2400,
    height: 1200,
    output: createWebpBlob(1024),
  });
  const file = createPngFile('banner.png', 400_000);

  const result = await compressImageForUpload(file, profile);

  assert.equal(result.status, 'compressed');
  assert.equal(result.file.type, 'image/webp');
  assert.equal(result.file.name, 'banner.webp');
  assert.equal(result.uploadedBytes, 1024);
  assert.equal(
    getValidatedImageExtension(
      result.file.type,
      Buffer.from(await result.file.arrayBuffer()),
    ),
    'webp',
  );
  assert.deepEqual(getBrowserState().drawnSize, [1000, 500]);
  assert.equal(getBrowserState().contextOptions.alpha, true);
  assert.equal(getBrowserState().canvas.width, 0);
  assert.equal(getBrowserState().canvas.height, 0);
});

test('keeps the original when WebP encoding would increase file size', async (t) => {
  stubBrowser(t, {
    width: 800,
    height: 600,
    output: new Blob([new Uint8Array(400_000)], { type: 'image/webp' }),
  });
  const file = createPngFile('logo.png', 300_000);

  const result = await compressImageForUpload(file, profile);

  assert.equal(result.status, 'unchanged');
  assert.equal(result.file, file);
});

test('falls back to the original when the browser cannot encode WebP', async (t) => {
  stubBrowser(t, {
    width: 2400,
    height: 1200,
    output: new Blob([new Uint8Array(1024)], { type: 'image/png' }),
  });
  const file = createPngFile('banner.png', 400_000);

  const result = await compressImageForUpload(file, profile);

  assert.equal(result.status, 'fallback');
  assert.equal(result.file, file);
});

test('does not flatten animated PNG uploads', async (t) => {
  const previousCreateImageBitmap = globalThis.createImageBitmap;
  const previousDocument = globalThis.document;
  let decoded = false;
  globalThis.createImageBitmap = async () => {
    decoded = true;
    throw new Error('Animated images should not be decoded for compression');
  };
  globalThis.document = {};
  t.after(() => {
    if (previousCreateImageBitmap === undefined) {
      delete globalThis.createImageBitmap;
    } else {
      globalThis.createImageBitmap = previousCreateImageBitmap;
    }
    if (previousDocument === undefined) {
      delete globalThis.document;
    } else {
      globalThis.document = previousDocument;
    }
  });
  const file = new File([
    new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
      0, 0, 0, 8, 0x61, 0x63, 0x54, 0x4c,
      0, 0, 0, 8, 0, 0, 0, 1, 0, 0, 0, 1,
      0, 0, 0, 0,
    ]),
  ], 'animated.png', { type: 'image/png' });

  const result = await compressImageForUpload(file, profile);

  assert.equal(result.status, 'fallback');
  assert.equal(result.file, file);
  assert.equal(decoded, false);
});

test('does not flatten animated WebP uploads', async (t) => {
  const previousCreateImageBitmap = globalThis.createImageBitmap;
  const previousDocument = globalThis.document;
  let decoded = false;
  globalThis.createImageBitmap = async () => {
    decoded = true;
    throw new Error('Animated images should not be decoded for compression');
  };
  globalThis.document = {};
  t.after(() => {
    if (previousCreateImageBitmap === undefined) {
      delete globalThis.createImageBitmap;
    } else {
      globalThis.createImageBitmap = previousCreateImageBitmap;
    }
    if (previousDocument === undefined) {
      delete globalThis.document;
    } else {
      globalThis.document = previousDocument;
    }
  });
  const webpHeader = new Uint8Array(21);
  webpHeader.set([0x52, 0x49, 0x46, 0x46], 0);
  webpHeader.set([0x57, 0x45, 0x42, 0x50], 8);
  webpHeader.set([0x56, 0x50, 0x38, 0x58], 12);
  webpHeader[20] = 0x02;
  const file = new File([webpHeader], 'animated.webp', { type: 'image/webp' });

  const result = await compressImageForUpload(file, profile);

  assert.equal(result.status, 'fallback');
  assert.equal(result.file, file);
  assert.equal(decoded, false);
});
