import { useCallback, useEffect, useState } from 'react';

/** Load data, with refresh and an error message. */
export function useLoad<T>(fn: () => Promise<T>, initial: T) {
  const [data, setData] = useState<T>(initial);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const reload = useCallback(async () => {
    setLoading(true); setErr(null);
    try { setData(await fn()); } catch (e) { setErr((e as Error).message); } finally { setLoading(false); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { reload(); }, [reload]);
  return { data, loading, err, reload };
}
