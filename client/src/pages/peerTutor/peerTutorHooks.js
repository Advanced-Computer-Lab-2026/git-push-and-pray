import { useCallback, useEffect, useRef, useState } from 'react';

/** Returns `value` once it has stopped changing for `delay` ms (debounced search). */
export function useDebounced(value, delay = 350) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

/**
 * Loads a paginated list: `load(page)` must resolve to { items, pagination }.
 * Re-runs when `deps` change (page resets to 1).
 */
export function usePagedList(load, deps = []) {
  const [page, setPage] = useState(1);
  const [state, setState] = useState({ items: [], totalPages: 1, loading: true, error: '' });
  const latest = useRef(0);
  const loadRef = useRef(load);
  loadRef.current = load;

  const refresh = useCallback(async (target = page) => {
    if (target !== page) { setPage(target); return; }
    const request = ++latest.current;
    setState((s) => ({ ...s, loading: true, error: '' }));
    try {
      const result = await loadRef.current(target);
      if (latest.current !== request) return;
      setState({ items: result.items || [], totalPages: result.pagination?.totalPages || 1, loading: false, error: '' });
    } catch (error) {
      if (latest.current !== request) return;
      setState({ items: [], totalPages: 1, loading: false, error: error.message });
    }
  }, [page]);

  const key = JSON.stringify(deps);
  useEffect(() => { setPage(1); }, [key]);
  useEffect(() => { refresh(page); return () => { latest.current += 1; }; }, [page, key, refresh]);

  return { ...state, page, setPage, refresh };
}

/** Polls `fetcher` every `interval` ms until `isDone(result)`; returns the latest result. */
// Allows ~4 minutes: the free LLM tier answers one request every 45 s, so jobs may wait in a queue.
export async function pollUntil(fetcher, isDone, { interval = 2500, attempts = 100 } = {}) {
  for (let i = 0; i < attempts; i += 1) {
    const result = await fetcher();
    if (isDone(result)) return result;
    await new Promise((resolve) => setTimeout(resolve, interval));
  }
  throw new Error('This is taking longer than expected. Refresh the page in a minute.');
}

export const formatDateTime = (value) => (value ? new Date(value).toLocaleString() : '—');
