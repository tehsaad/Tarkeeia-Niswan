import { useCallback, useEffect, useRef, useState } from 'react';
import { isNetworkError, readCache, writeCache } from '../lib/net';

/**
 * Load data, with refresh and an error message. With a cache key, the last good
 * copy is shown at once and kept when the network fails; `stale` then says the
 * screen may be out of date and `updatedAt` says from when.
 */
export function useLoad<T>(fn: () => Promise<T>, initial: T, cacheKey?: string) {
  const [data, setData] = useState<T>(initial);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const fresh = useRef(false);
  const reload = useCallback(async () => {
    setLoading(true); setErr(null);
    try {
      const v = await fn();
      fresh.current = true;
      setData(v); setStale(false); setUpdatedAt(Date.now());
      if (cacheKey) writeCache(cacheKey, v);
    } catch (e) {
      if (isNetworkError(e)) setStale(true); else setErr((e as Error).message);
    } finally { setLoading(false); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cacheKey]);
  useEffect(() => {
    if (cacheKey) readCache<T>(cacheKey).then((c) => { if (c && !fresh.current) { setData(c.data); setUpdatedAt(c.at); } });
    reload();
  }, [reload, cacheKey]);
  return { data, loading, err, reload, stale, updatedAt };
}
