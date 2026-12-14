import { STORAGE_KEY_PREFIX } from './storageKeys';
import { logger } from './logger';

export type StorageAreaName = 'local' | 'session';

export interface StorageWriteResult {
  ok: boolean;
  quotaExceeded: boolean;
}

function getStorage(area: StorageAreaName): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    return area === 'local' ? window.localStorage : window.sessionStorage;
  } catch {
    // Storage access can throw in restricted contexts (e.g., disabled cookies or private modes).
    return null;
  }
}

function isQuotaError(err: unknown): boolean {
  if (typeof DOMException !== 'undefined' && err instanceof DOMException) {
    return (
      err.name === 'QuotaExceededError' ||
      err.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
      err.code === 22 ||
      err.code === 1014
    );
  }
  return err instanceof Error && /quota/i.test(err.message);
}

export const safeStorage = {
  get(key: string, area: StorageAreaName = 'local'): string | null {
    const store = getStorage(area);
    if (!store) return null;
    try {
      return store.getItem(key);
    } catch {
      // Blocked storage access returns null instead of crashing callers.
      return null;
    }
  },

  set(key: string, value: string, area: StorageAreaName = 'local'): StorageWriteResult {
    const store = getStorage(area);
    if (!store) return { ok: false, quotaExceeded: false };
    try {
      store.setItem(key, value);
      return { ok: true, quotaExceeded: false };
    } catch (err: unknown) {
      const quotaExceeded = isQuotaError(err);
      logger.error(`Storage write failed for "${key}"`, err instanceof Error ? err.message : err);
      return { ok: false, quotaExceeded };
    }
  },

  remove(key: string, area: StorageAreaName = 'local'): void {
    const store = getStorage(area);
    if (!store) return;
    try {
      store.removeItem(key);
    } catch {
      // Deletion failures in locked-down browsers are non-fatal.
    }
  },

  clearByPrefix(prefix: string = STORAGE_KEY_PREFIX): void {
    for (const area of ['local', 'session'] as const) {
      const store = getStorage(area);
      if (!store) continue;
      try {
        // Snapshot matching keys first so index shifts during removal never skip entries.
        const matchingKeys: string[] = [];
        for (let i = 0; i < store.length; i += 1) {
          const k = store.key(i);
          if (k && k.startsWith(prefix)) {
            matchingKeys.push(k);
          }
        }
        for (const k of matchingKeys) {
          store.removeItem(k);
        }
      } catch {
        // Ignore locked storage areas while continuing cleanup in the other area.
      }
    }
  },
};
