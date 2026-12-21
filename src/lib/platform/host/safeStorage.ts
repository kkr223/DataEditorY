export interface SimpleStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/**
 * Wraps a browser Storage getter so opaque origins (e.g. Android content:// or
 * restricted file://) that throw SecurityError on property access or mutation
 * degrade cleanly to an in-memory Map instead of crashing the app.
 */
export function createSafeStorage(getNative: () => Storage | undefined): SimpleStorage {
  const memory = new Map<string, string>();
  const resolveNative = (): Storage | null => {
    try {
      return getNative() ?? null;
    } catch {
      return null;
    }
  };

  return {
    getItem(key) {
      const native = resolveNative();
      if (native) {
        try {
          const value = native.getItem(key);
          if (value !== null) return value;
        } catch {
          // Fall through to in-memory fallback.
        }
      }
      return memory.get(key) ?? null;
    },
    setItem(key, value) {
      memory.set(key, value);
      const native = resolveNative();
      if (!native) return;
      try {
        native.setItem(key, value);
      } catch {
        // Ignore SecurityError / QuotaExceededError; value remains in memory.
      }
    },
    removeItem(key) {
      memory.delete(key);
      const native = resolveNative();
      if (!native) return;
      try {
        native.removeItem(key);
      } catch {
        // Ignore SecurityError.
      }
    },
  };
}

export const safeLocalStorage = createSafeStorage(() => globalThis.localStorage);
export const safeSessionStorage = createSafeStorage(() => globalThis.sessionStorage);
