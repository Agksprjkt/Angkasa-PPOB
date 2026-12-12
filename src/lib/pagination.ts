export type PaginationToken = number | 'ellipsis-start' | 'ellipsis-end';

export function getPaginationTokens(currentPage: number, totalPages: number): PaginationToken[] {
  const pageCount = Math.max(0, Math.floor(totalPages));
  if (pageCount === 0) return [];

  const page = Math.min(pageCount, Math.max(1, Math.floor(currentPage)));
  if (pageCount <= 7) {
    return Array.from({ length: pageCount }, (_, index) => index + 1);
  }

  if (page <= 4) {
    return [1, 2, 3, 4, 5, 'ellipsis-end', pageCount];
  }

  if (page >= pageCount - 3) {
    return [1, 'ellipsis-start', pageCount - 4, pageCount - 3, pageCount - 2, pageCount - 1, pageCount];
  }

  return [1, 'ellipsis-start', page - 1, page, page + 1, 'ellipsis-end', pageCount];
}
