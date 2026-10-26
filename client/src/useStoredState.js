import { useState, useEffect } from 'react';

/**
 * useState that automatically remembers the last used value in localStorage,
 * so every preference (engine, model, rename mode, filters, etc.) becomes the
 * default the next time the app is opened.
 */
export function useStoredState(key, defaultValue) {
  const [value, setValue] = useState(() => {
    try {
      const stored = localStorage.getItem(key);
      if (stored === null) return defaultValue;
      if (typeof defaultValue === 'boolean') return stored === 'true';
      if (typeof defaultValue === 'number') {
        const parsed = Number(stored);
        return Number.isFinite(parsed) ? parsed : defaultValue;
      }
      return stored;
    } catch {
      return defaultValue;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(key, String(value));
    } catch {
      // localStorage can be unavailable (e.g. private mode) — ignore
    }
  }, [key, value]);

  return [value, setValue];
}

export default useStoredState;
