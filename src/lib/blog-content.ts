export const blogStatuses = ['draft', 'scheduled', 'published'] as const;
export type BlogStatus = (typeof blogStatuses)[number];

export type BlogContentInput = {
  title: string; slug?: string; excerpt?: string; content: string; status: BlogStatus;
  scheduledAt?: string | null; seoTitle?: string; seoDescription?: string;
  coverFile?: string | null; coverAlt?: string; categories?: string[]; tags?: string[];
};

const allowedTags = new Set(['p', 'br', 'h2', 'h3', 'h4', 'strong', 'b', 'em', 'i', 'u', 's', 'blockquote', 'ul', 'ol', 'li', 'a', 'img', 'hr']);
const voidTags = new Set(['br', 'img', 'hr']);

export function normalizeBlogInput(input: BlogContentInput) {
  const title = input.title.trim();
  const slug = slugifyBlogTitle(input.slug?.trim() || title);
  if (!title || title.length > 180 || !slug || input.content.length > 500_000 || (input.excerpt?.length ?? 0) > 500 || (input.seoTitle?.length ?? 0) > 180 || (input.seoDescription?.length ?? 0) > 320 || (input.coverAlt?.length ?? 0) > 300) throw new Error('INVALID_BLOG_POST');
  if (!blogStatuses.includes(input.status)) throw new Error('INVALID_BLOG_STATUS');
  const scheduledAt = input.scheduledAt ? new Date(input.scheduledAt) : null;
  if (input.status === 'scheduled' && (!scheduledAt || !Number.isFinite(scheduledAt.getTime()) || scheduledAt.getTime() <= Date.now())) throw new Error('INVALID_BLOG_SCHEDULE');
  if (input.coverFile && !/^[\\da-f-]{36}\\.(?:jpg|png|webp)$/i.test(input.coverFile)) throw new Error('INVALID_BLOG_COVER');
  const categories = [...new Set((input.categories ?? []).map((value) => value.trim()).filter(Boolean))].slice(0, 12);
  const tags = [...new Set((input.tags ?? []).map((value) => value.trim()).filter(Boolean))].slice(0, 30);
  if ([...categories, ...tags].some((value) => value.length > 50)) throw new Error('INVALID_BLOG_TAXONOMY');
  return { title, slug, excerpt: (input.excerpt ?? '').trim(), content: sanitizeBlogHtml(input.content), status: input.status, scheduledAt, publishedAt: input.status === 'published' ? new Date() : null, seoTitle: (input.seoTitle ?? '').trim(), seoDescription: (input.seoDescription ?? '').trim(), coverFile: input.coverFile || null, coverAlt: (input.coverAlt ?? '').trim(), categories: JSON.stringify(categories), tags: JSON.stringify(tags) };
}

export function slugifyBlogTitle(title: string) {
  return title.normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 120);
}

function safeHref(value: string) {
  try {
    if (value.includes('&') || /[\u0000-\u0020]/.test(value)) return null;
    const url = new URL(value, 'https://local.invalid');
    if (url.origin === 'https://local.invalid' && value.startsWith('/')) return value;
    return ['https:', 'mailto:'].includes(url.protocol) ? value : null;
  } catch { return null; }
}

export function sanitizeBlogHtml(input: string) {
  const withoutDangerousBlocks = input.replace(/<(script|style|iframe|object|embed|svg|math)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '').replace(/<(script|style|iframe|object|embed|svg|math)\b[^>]*\/?\s*>/gi, '').replace(/<!--[\s\S]*?-->/g, '');
  return withoutDangerousBlocks.replace(/<\/?([a-zA-Z0-9-]+)\b([^>]*)>/g, (raw, rawTag: string, rawAttrs: string) => {
    const tag = rawTag.toLowerCase();
    if (!allowedTags.has(tag)) return '';
    if (raw.startsWith('</')) return voidTags.has(tag) ? '' : `</${tag}>`;
    const close = raw.endsWith('/>') && !voidTags.has(tag);
    let attrs = '';
    if (tag === 'a') {
      const href = rawAttrs.match(/\bhref\s*=\s*(["'])(.*?)\1/i)?.[2];
      const safe = href ? safeHref(href) : null;
      if (safe) attrs += ` href="${safe.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}" rel="noopener noreferrer"`;
      const title = rawAttrs.match(/\btitle\s*=\s*(["'])(.*?)\1/i)?.[2];
      if (title) attrs += ` title="${title.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}"`;
    } else if (tag === 'img') {
      const src = rawAttrs.match(/\bsrc\s*=\s*(["'])(.*?)\1/i)?.[2];
      const alt = rawAttrs.match(/\balt\s*=\s*(["'])(.*?)\1/i)?.[2];
      if (src && /^\/api\/blog-assets\/[\da-f-]+\.(?:jpg|png|webp)$/i.test(src)) attrs += ` src="${src}" alt="${(alt ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot')}" loading="lazy"`;
      else return '';
    }
    return `<${tag}${attrs}>${close ? `</${tag}>` : ''}`;
  }).replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '').replace(/\s+style\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
}

export function escapeBlogHtml(input: string) {
  return input.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
