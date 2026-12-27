export const blogStatuses = ['draft', 'scheduled', 'published'] as const;
export type BlogStatus = (typeof blogStatuses)[number];

export type BlogContentInput = {
  title: string; slug?: string; excerpt?: string; content: string; status: BlogStatus;
  scheduledAt?: string | null; seoTitle?: string; seoDescription?: string;
  coverFile?: string | null; coverAlt?: string; categories?: string[]; tags?: string[];
};

export const blogFonts = ['Inter', 'Lora', 'Merriweather'] as const;
export const blogFontSizes = ['14px', '16px', '18px', '20px', '24px', '32px', '40px'] as const;
const allowedTags = new Set(['p', 'div', 'span', 'font', 'br', 'h2', 'h3', 'h4', 'strong', 'b', 'em', 'i', 'u', 's', 'blockquote', 'ul', 'ol', 'li', 'a', 'img', 'hr']);
const voidTags = new Set(['br', 'img', 'hr']);

export function normalizeBlogInput(input: BlogContentInput) {
  if (!input || typeof input.title !== 'string' || typeof input.content !== 'string' || ['slug', 'excerpt', 'seoTitle', 'seoDescription', 'coverAlt', 'coverFile', 'scheduledAt'].some((key) => { const value = input[key as keyof BlogContentInput]; return value != null && typeof value !== 'string'; })) throw new Error('INVALID_BLOG_POST');
  if ([input.categories, input.tags].some((values) => values != null && (!Array.isArray(values) || values.some((value) => typeof value !== 'string')))) throw new Error('INVALID_BLOG_TAXONOMY');
  const title = input.title.trim();
  const slug = slugifyBlogTitle(input.slug?.trim() || title);
  if (!title || title.length > 180 || !slug || input.content.length > 500_000 || (input.excerpt?.length ?? 0) > 500 || (input.seoTitle?.length ?? 0) > 180 || (input.seoDescription?.length ?? 0) > 320 || (input.coverAlt?.length ?? 0) > 300) throw new Error('INVALID_BLOG_POST');
  if (!blogStatuses.includes(input.status)) throw new Error('INVALID_BLOG_STATUS');
  const scheduledAt = input.scheduledAt ? new Date(input.scheduledAt) : null;
  if (input.status === 'scheduled' && (!scheduledAt || !Number.isFinite(scheduledAt.getTime()) || scheduledAt.getTime() <= Date.now())) throw new Error('INVALID_BLOG_SCHEDULE');
  if (input.coverFile && !/^[\da-f-]{36}\.(?:jpg|png|webp)$/i.test(input.coverFile)) throw new Error('INVALID_BLOG_COVER');
  const categories = [...new Set((input.categories ?? []).map((value) => value.trim()).filter(Boolean))].slice(0, 12);
  const tags = [...new Set((input.tags ?? []).map((value) => value.trim()).filter(Boolean))].slice(0, 30);
  if ([...categories, ...tags].some((value) => value.length > 50)) throw new Error('INVALID_BLOG_TAXONOMY');
  return { title, slug, excerpt: (input.excerpt ?? '').trim(), content: sanitizeBlogHtml(input.content), status: input.status, scheduledAt, publishedAt: input.status === 'published' ? new Date() : null, seoTitle: (input.seoTitle ?? '').trim(), seoDescription: (input.seoDescription ?? '').trim(), coverFile: input.coverFile || null, coverAlt: (input.coverAlt ?? '').trim(), categories: JSON.stringify(categories), tags: JSON.stringify(tags) };
}

export function slugifyBlogTitle(title: string) {
  return title.normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 120);
}

export function safeBlogHref(value: string) {
  try {
    if (/[\u0000-\u0020<>"'\\]/.test(value)) return null;
    const url = new URL(value, 'https://local.invalid');
    if (value.startsWith('/') && !value.startsWith('//') && url.origin === 'https://local.invalid') return value;
    return /^(https:\/\/|mailto:)/i.test(value) && ['https:', 'mailto:'].includes(url.protocol) ? value : null;
  } catch { return null; }
}

function decodeAttribute(value: string) {
  return value.replace(/&(#x[\da-f]+|#\d+|amp|quot|apos|lt|gt);/gi, (raw, entity: string) => {
    if (entity[0] === '#') {
      const code = entity[1].toLowerCase() === 'x' ? parseInt(entity.slice(2), 16) : Number(entity.slice(1));
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '\uFFFD';
    }
    return ({ amp: '&', quot: '"', apos: "'", lt: '<', gt: '>' } as Record<string, string>)[entity.toLowerCase()] ?? raw;
  });
}

export function sanitizeBlogHtml(input: string) {
  const source = input.replace(/<(script|style|iframe|object|embed|svg|math)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '').replace(/<!--[\s\S]*?-->/g, '');
  // ponytail: bounded editorial HTML, not arbitrary HTML/CSS; extend explicit allowlists for new controls.
  return source.replace(/<\/?([a-zA-Z0-9-]+)\b((?:"[^"]*"|'[^']*'|[^'">])*)>|<[^>]*>|</g, (raw, rawTag?: string, rawAttrs = '') => {
    if (!rawTag) return raw === '<' ? '&lt;' : '';
    const originalTag = rawTag.toLowerCase();
    if (!allowedTags.has(originalTag)) return '';
    const tag = originalTag === 'font' ? 'span' : originalTag;
    if (raw.startsWith('</')) return voidTags.has(tag) ? '' : `</${tag}>`;
    const attributes: Record<string, string> = {};
    for (const match of rawAttrs.matchAll(/([^\s=/'"<>]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s'"=<>`]+))/g)) {
      const name = match[1].toLowerCase();
      if (!(name in attributes)) attributes[name] = decodeAttribute(match[2] ?? match[3] ?? match[4]);
    }
    const styles = new Map<string, string>();
    for (const declaration of (attributes.style ?? '').split(';')) {
      const [property, ...parts] = declaration.split(':');
      const value = parts.join(':').trim().replace(/^['"]|['"]$/g, '');
      const key = property.trim().toLowerCase();
      if (key === 'font-family' && blogFonts.some((font) => font === value)) styles.set(key, value);
      if (key === 'font-size' && blogFontSizes.some((size) => size === value)) styles.set(key, value);
      if (key === 'text-align' && ['left', 'center', 'right', 'justify'].includes(value)) styles.set(key, value);
      if (key === 'font-weight' && ['bold', '700'].includes(value)) styles.set(key, 'bold');
      if (key === 'font-style' && value === 'italic') styles.set(key, value);
      if (key === 'text-decoration' && value === 'underline') styles.set(key, value);
    }
    if (originalTag === 'font') {
      if (blogFonts.some((font) => font === attributes.face)) styles.set('font-family', attributes.face);
      if (/^[1-7]$/.test(attributes.size ?? '')) styles.set('font-size', blogFontSizes[Number(attributes.size) - 1]);
    }
    if (['left', 'center', 'right', 'justify'].includes(attributes.align)) styles.set('text-align', attributes.align);
    let attrs = styles.size ? ` style="${[...styles].map(([key, value]) => `${key}: ${value}`).join('; ')}"` : '';
    if (tag === 'a') {
      const safe = safeBlogHref(attributes.href ?? '');
      if (safe) attrs += ` href="${escapeBlogHtml(safe)}" rel="noopener noreferrer"`;
      if (attributes.title) attrs += ` title="${escapeBlogHtml(attributes.title)}"`;
    } else if (tag === 'img') {
      if (!/^\/api\/blog-assets\/[\da-f-]{36}\.(?:jpg|png|webp)$/i.test(attributes.src ?? '')) return '';
      attrs += ` src="${attributes.src}" alt="${escapeBlogHtml(attributes.alt ?? '')}" loading="lazy"`;
    }
    return `<${tag}${attrs}>${raw.endsWith('/>') && !voidTags.has(tag) ? `</${tag}>` : ''}`;
  });
}

export function blogTaxonomyValues(value: string | string[]) {
  if (Array.isArray(value)) return value.filter((item): item is string => typeof item === 'string');
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : [];
  } catch { return []; }
}

export function countBlogWords(input: string) {
  const text = decodeAttribute(sanitizeBlogHtml(input)
    .replace(/<\/?(?:p|div|br|h[234]|li|ul|ol|blockquote|hr)\b[^>]*>/gi, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/gi, ' '));
  return text.trim().split(/\s+/u).filter(Boolean).length;
}

export function escapeBlogHtml(input: string) {
  return input.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
