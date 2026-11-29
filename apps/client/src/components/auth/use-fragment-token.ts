'use client';

import { useEffect, useState } from 'react';

/** Reads `#token=` once after mount (no hydration mismatch) and strips it from the address bar. */
export function useFragmentToken(): { token: string; ready: boolean } {
  const [token, setToken] = useState('');
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const found = new URLSearchParams(window.location.hash.replace(/^#/, '')).get('token');
    if (found) {
      setToken(found);
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
    setReady(true);
  }, []);
  return { token, ready };
}
