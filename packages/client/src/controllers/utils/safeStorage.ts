const memoryFallback = new Map<string, string>();

/**
 * Safely reads a string value from `localStorage`, falling back to an
 * in-memory Map when browser storage is unavailable or throws (e.g.
 * `SecurityError` in privacy-restricted or sandboxed contexts).
 */
export function safeStorageGetItem(key: string): string | null {
  try {
    if (typeof localStorage !== 'undefined') {
      const value = localStorage.getItem(key);
      if (value !== null) {
        return value;
      }
    }
  } catch {
    // Fall through to in-memory fallback
  }
  return memoryFallback.get(key) ?? null;
}

/**
 * Safely writes a string value to `localStorage`, falling back to an
 * in-memory Map when browser storage is unavailable or throws (e.g.
 * `SecurityError` or `QuotaExceededError`).
 *
 * Returns `true` if persisted to `localStorage`, `false` if stored only in memory.
 */
export function safeStorageSetItem(key: string, value: string): boolean {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, value);
      memoryFallback.delete(key);
      return true;
    }
  } catch {
    // Fall back to in-memory storage
  }
  memoryFallback.set(key, value);
  return false;
}

/**
 * Safely removes a key from `localStorage` and the in-memory fallback.
 */
export function safeStorageRemoveItem(key: string): void {
  memoryFallback.delete(key);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage access errors
  }
}

/**
 * Clears the in-memory fallback map (primarily for unit tests).
 */
export function clearSafeStorageFallback(): void {
  memoryFallback.clear();
}
