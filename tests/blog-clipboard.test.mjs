import assert from 'node:assert/strict';
import test from 'node:test';
import { getBlogClipboardImages } from '../src/lib/blog-clipboard.ts';

test('clipboard image extraction accepts image files and ignores non-image payloads', () => {
  const png = { name: 'screenshot.png' };
  const items = [
    { kind: 'file', type: 'image/png', getAsFile: () => png },
    { kind: 'string', type: 'text/html', getAsFile: () => null },
    { kind: 'file', type: 'image/jpeg', getAsFile: () => null },
    { kind: 'file', type: 'text/plain', getAsFile: () => ({ name: 'notes.txt' }) },
  ];
  assert.deepEqual(getBlogClipboardImages(items), [png]);
});
