'use client';

import { useCallback, useSyncExternalStore } from 'react';

// Remembers which failed transactions the customer has already looked at, so the
// bell badge counts only new failures. localStorage rather than a table: this is
// per-device UI state, and a server-side flag would need an API round trip for
// every page view.
const storageKey = 'ppob-seen-failed';
const changeEvent = 'ppob-seen-failed-change';

function readSeen(): string[] {
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((value): value is string => typeof value === 'string')
      : [];
  } catch {
    return [];
  }
}

function countUnseen(failedIds: readonly string[]) {
  const seen = new Set(readSeen());
  return failedIds.filter((id) => !seen.has(id)).length;
}

export function markFailedSeen(failedIds: readonly string[]) {
  try {
    const seen = new Set(readSeen());
    for (const id of failedIds) seen.add(id);
    // Bounded so the key cannot grow forever on a long-lived device.
    window.localStorage.setItem(storageKey, JSON.stringify([...seen].slice(-200)));
  } catch {
    // Private mode or storage disabled: the badge simply stays visible.
  }
  window.dispatchEvent(new Event(changeEvent));
}

/**
 * Counts failures this device has not opened yet. useSyncExternalStore keeps the
 * read out of an effect, so the server render (0) and the client render agree and
 * no cascading render is triggered.
 */
export function useUnseenFailedCount(failedIds: readonly string[]) {
  const subscribe = useCallback((onChange: () => void) => {
    window.addEventListener(changeEvent, onChange);
    window.addEventListener('storage', onChange);
    return () => {
      window.removeEventListener(changeEvent, onChange);
      window.removeEventListener('storage', onChange);
    };
  }, []);
  const getSnapshot = useCallback(() => countUnseen(failedIds), [failedIds]);
  return useSyncExternalStore(subscribe, getSnapshot, () => 0);
}

