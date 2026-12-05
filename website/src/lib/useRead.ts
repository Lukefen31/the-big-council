import { useCallback, useEffect, useRef, useState } from 'react';
import type { ApiResult } from './api';

export function useRead<T>(request: (signal: AbortSignal) => Promise<ApiResult<T>>, delay = 0) {
  const [result, setResult] = useState<ApiResult<T> | null>(null);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const active = useRef<AbortController | null>(null);
  const refresh = useCallback(async () => {
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    setLoading(true);
    setResult(null);
    const next = await request(controller.signal);
    if (controller.signal.aborted) return;
    setResult(next);
    setLastUpdated(next.connected ? new Date().toLocaleTimeString() : null);
    setLoading(false);
  }, [request]);
  useEffect(() => {
    setLoading(true);
    setResult(null);
    const timer = window.setTimeout(refresh, delay);
    return () => {
      window.clearTimeout(timer);
      active.current?.abort();
    };
  }, [refresh, delay]);
  return { data: result?.data ?? null, connected: result?.connected ?? false, error: result?.error ?? null, loading, lastUpdated, refresh };
}
