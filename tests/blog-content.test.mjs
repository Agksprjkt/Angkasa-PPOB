import assert from 'node:assert/strict';
import test from 'node:test';
import { blogTaxonomyValues, countBlogWords, normalizeBlogInput, safeBlogHref, sanitizeBlogHtml, slugifyBlogTitle } from '../src/lib/blog-content.ts';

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

test('blog cover accepts uploaded filenames and rejects paths or unsupported extensions', () => {
  const post = { title: 'Artikel dengan cover', content: '<p>Isi</p>', status: 'draft' };
  const id = '550e8400-e29b-41d4-a716-446655440000';
  for (const extension of ['jpg', 'png', 'webp']) {
    const coverFile = `${id}.${extension}`;
    assert.equal(normalizeBlogInput({ ...post, coverFile }).coverFile, coverFile);
  }
  for (const coverFile of [`../${id}.png`, `${id}xpng`, `${id}.svg`, `${id}.png/extra`, `https://example.com/${id}.png`]) {
    assert.throws(() => normalizeBlogInput({ ...post, coverFile }), /INVALID_BLOG_COVER/);
  }
  assert.equal(normalizeBlogInput({ ...post, coverFile: null }).coverFile, null);
});

test('slug and post metadata normalize with strict schedule and cover checks', () => {
  assert.equal(slugifyBlogTitle('Cara Bayar Tagihan PLN!'), 'cara-bayar-tagihan-pln');
  assert.equal(slugifyBlogTitle('Tombol & promo é'), 'tombol-promo-e');
  assert.throws(() => normalizeBlogInput({ title: 'Jadwal salah', content: '', status: 'scheduled', scheduledAt: 'invalid' }), /INVALID_BLOG_SCHEDULE/);
  assert.throws(() => normalizeBlogInput({ title: 'Cover salah', content: '', status: 'draft', coverFile: '../secret.png' }), /INVALID_BLOG_COVER/);
});

test('selected fonts, sizes and alignment survive normalization and repeated sanitizing', () => {
  const input = '<div align="center"><font face="Lora" size="5">Selected</font> normal <span style="font-family: Merriweather; font-size: 16px; text-align: right; color: red; position: fixed">text</span></div>';
  const expected = '<div style="text-align: center"><span style="font-family: Lora; font-size: 24px">Selected</span> normal <span style="font-family: Merriweather; font-size: 16px; text-align: right">text</span></div>';
  assert.equal(sanitizeBlogHtml(input), expected);
  assert.equal(sanitizeBlogHtml(expected), expected);
  assert.equal(normalizeBlogInput({ title: 'Fonts', content: input, status: 'draft' }).content, expected);
  assert.equal(sanitizeBlogHtml('<font face="Comic Sans MS" size="9">Plain</font><span style="font-size: 999px; font-family: url(evil); background: red">safe</span>'), '<span>Plain</span><span>safe</span>');
});

test('links reject encoded scripts and retain escaped query strings without double escaping', () => {
  for (const href of ['javascript:alert(1)', '//evil.test', '/\\evil.test', 'http://example.com', 'https://example.com/"x']) assert.equal(safeBlogHref(href), null);
  assert.equal(sanitizeBlogHtml('<a href="&#106;avascript:alert(1)">bad</a>'), '<a>bad</a>');
  const html = '<a href="https://example.com/?a=1&amp;b=2" rel="noopener noreferrer">help</a>';
  assert.equal(sanitizeBlogHtml(html), html);
  assert.equal(sanitizeBlogHtml(sanitizeBlogHtml(html)), html);
});

test('taxonomy reopens stored JSON and sends arrays accepted by normalization', () => {
  for (const value of ['["News","Tips"]', ['News', 'Tips']]) {
    const categories = blogTaxonomyValues(value);
    assert.deepEqual(categories, ['News', 'Tips']);
    assert.equal(normalizeBlogInput({ title: 'Categories', content: '', status: 'draft', categories }).categories, '["News","Tips"]');
  }
  assert.deepEqual(blogTaxonomyValues('invalid'), []);
  assert.deepEqual(blogTaxonomyValues('[null,3,"News"]'), ['News']);
  assert.throws(() => normalizeBlogInput({ title: 'Bad', content: '', status: 'draft', categories: '["News"]' }), /INVALID_BLOG_TAXONOMY/);
});

test('word count ignores markup, separates blocks, and decodes whitespace entities', () => {
  assert.equal(countBlogWords('<p>Hello <b>world</b></p><p>Next&nbsp;line<br>last&#32;word</p>'), 6);
  assert.equal(countBlogWords('<p><br></p><img src="/api/blog-assets/550e8400-e29b-41d4-a716-446655440000.webp" alt="Not counted">'), 0);
  assert.equal(countBlogWords('<script>not counted</script>'), 0);
});
