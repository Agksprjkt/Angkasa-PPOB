type ClipboardItemLike = Pick<DataTransferItem, 'kind' | 'type' | 'getAsFile'>;

export function getBlogClipboardImages(items: Iterable<ClipboardItemLike>) {
  return Array.from(items).flatMap((item) => {
    if (item.kind !== 'file' || !item.type.startsWith('image/')) return [];
    const file = item.getAsFile();
    return file ? [file] : [];
  });
}
