import { useEffect, useState } from 'react';

// Runs loader() (must return a promise) whenever deps change.
// Returns { data, error, loading }.
export default function useFetch(loader, deps = []) {
  const [state, setState] = useState({ data: null, error: null, loading: true });

  useEffect(() => {
    let cancelled = false;
    setState((previous) => ({ ...previous, error: null, loading: true }));
    loader()
      .then((data) => {
        if (!cancelled) setState({ data, error: null, loading: false });
      })
      .catch((err) => {
        if (!cancelled) {
          setState({
            data: null,
            error: err.response?.data?.message ?? err.message,
            loading: false,
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, deps);

  return state;
}
