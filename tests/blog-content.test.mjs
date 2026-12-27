import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeBlogInput, sanitizeBlogHtml, slugifyBlogTitle } from '../src/lib/blog-content.ts';

test('blog HTML sanitizer retains editorial markup but removes executable attributes and dangerous blocks', () => {
  const html = sanitizeBlogHtml('<h2 onclick="steal()">Panduan</h2><script>alert(1)</script><a href="javascript:alert(2)" target="_blank">link</a><img src="https://evil.test/x.png" onerror="bad()"><p style="background:url(javascript:bad())">Aman</p>');
  assert.equal(html, '<h2>Panduan</h2><a>link</a><p>Aman</p>');
  assert.doesNotMatch(html, /script|onclick|javascript|onerror|style/i);
});

test('blog sanitizer only accepts locally stored image assets and safe links', () => {
  const html = sanitizeBlogHtml('<p><a href="https://example.com/help">Bantuan</a><img src="/api/blog-assets/550e8400-e29b-41d4-a716-446655440000.webp" alt="Ikon"></p>');
  assert.match(html, /href="https:\/\/example.com\/help"/);
  assert.match(html, /src="\/api\/blog-assets\/550e8400-e29b-41d4-a716-446655440000.webp" alt="Ikon"/);
});

test('slug and post metadata normalize with strict schedule and cover checks', () => {
  assert.equal(slugifyBlogTitle('Cara Bayar Tagihan PLN!'), 'cara-bayar-tagihan-pln');
  assert.equal(slugifyBlogTitle('Tombol & promo é'), 'tombol-promo-e');
  assert.throws(() => normalizeBlogInput({ title: 'Jadwal salah', content: '', status: 'scheduled', scheduledAt: 'invalid' }), /INVALID_BLOG_SCHEDULE/);
  assert.throws(() => normalizeBlogInput({ title: 'Cover salah', content: '', status: 'draft', coverFile: '../secret.png' }), /INVALID_BLOG_COVER/);
});
