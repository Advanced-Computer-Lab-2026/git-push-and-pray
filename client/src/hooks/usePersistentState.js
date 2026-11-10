import { useCallback, useState } from 'react';

// useState that remembers its value in localStorage (filters, view choices). Storage can be missing or
// blocked, so every access is guarded and the page works without it.
export default function usePersistentState(key, initialValue) {
  const [value, setValue] = useState(() => {
    try {
      const saved = window.localStorage.getItem(key);
      return saved == null ? initialValue : JSON.parse(saved);
    } catch {
      return initialValue;
    }
  });

  const update = useCallback(
    (next) => {
      setValue((current) => {
        const resolved = typeof next === 'function' ? next(current) : next;
        try {
          window.localStorage.setItem(key, JSON.stringify(resolved));
        } catch {
          /* not persisted; still works for this visit */
        }
        return resolved;
      });
    },
    [key],
  );

  return [value, update];
}
