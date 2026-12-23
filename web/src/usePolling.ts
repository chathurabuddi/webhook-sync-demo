import { useCallback, useEffect, useState } from 'react';

const POLL_INTERVAL_MS = 1_000;

export function usePolling<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null);
  const [failed, setFailed] = useState(false);

  const refresh = useCallback(async () => {
    try {
      setData(await load());
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [load]);

  useEffect(() => {
    let timer: number | undefined;
    let active = true;
    async function poll() {
      await refresh();
      if (active) timer = window.setTimeout(poll, POLL_INTERVAL_MS);
    }
    void poll();
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [refresh]);

  return { data, failed, refresh };
}
