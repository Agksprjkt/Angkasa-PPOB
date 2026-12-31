export interface PublicBlogPost {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  coverFile: string | null;
  coverAlt: string;
}

export async function latestPublicArticles(signal?: AbortSignal): Promise<PublicBlogPost[]> {
  const response = await fetch('/api/blog', { cache: 'no-store', signal });
  const result: unknown = await response.json();
  if (!response.ok || typeof result !== 'object' || result === null || !('posts' in result) || !Array.isArray(result.posts)) {
    throw new Error('Artikel belum dapat dimuat.');
  }
  return result.posts.filter((post): post is PublicBlogPost =>
    typeof post === 'object' && post !== null &&
    typeof post.id === 'string' && typeof post.slug === 'string' &&
    typeof post.title === 'string' && typeof post.excerpt === 'string' &&
    (post.coverFile === null || typeof post.coverFile === 'string') &&
    typeof post.coverAlt === 'string',
  );
}
