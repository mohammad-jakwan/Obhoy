'use client';
// Keep a screen fresh: Supabase Realtime broadcast when it's configured,
// polling always (faster when there is no realtime), and a fetch when the
// phone comes back to the tab.
import { useEffect, useRef } from 'react';

export interface RealtimeConfig {
  url: string;
  anonKey: string;
}

export function useLive(o: { topics: string[]; realtime: RealtimeConfig | null; refresh: () => void; pollMs?: number }) {
  const refresh = useRef(o.refresh);
  useEffect(() => {
    refresh.current = o.refresh;
  });
  const key = o.topics.join('|');
  const pollMs = o.realtime ? 15000 : (o.pollMs ?? 3000);

  useEffect(() => {
    const id = setInterval(() => refresh.current(), pollMs);
    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh.current();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onVisible);
    };
  }, [pollMs]);

  const url = o.realtime?.url;
  const anonKey = o.realtime?.anonKey;
  useEffect(() => {
    if (!url || !anonKey || !key) return;
    let cancelled = false;
    let cleanup = () => {};
    import('@supabase/supabase-js')
      .then(({ createClient }) => {
        if (cancelled) return;
        const client = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
        const channels = key.split('|').map((name) =>
          client
            .channel(name)
            .on('broadcast', { event: 'changed' }, () => refresh.current())
            .subscribe(),
        );
        cleanup = () => {
          for (const c of channels) void client.removeChannel(c);
        };
      })
      .catch(() => {
        /* polling keeps working */
      });
    return () => {
      cancelled = true;
      cleanup();
    };
  }, [url, anonKey, key]);
}
