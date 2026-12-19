const imageNamePattern = /^[\da-f-]{36}\.(jpg|png|webp)$/i;

export type MediaId = { folder: string; filename: string };

/** Parses `folder:<uuid>.<ext>` and rejects folders outside the allowlist. */
export function parseMediaId(id: string, folders: readonly string[]): MediaId | null {
  const separator = id.indexOf(':');
  if (separator < 0) return null;
  const folder = id.slice(0, separator);
  const filename = id.slice(separator + 1);
  if (!folders.includes(folder) || !imageNamePattern.test(filename)) return null;
  return { folder, filename };
}
