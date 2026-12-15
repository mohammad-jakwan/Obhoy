// Live updates. After every change the server sends an empty "changed"
// message on Supabase Realtime broadcast; screens that hear it fetch fresh
// data through the server. Messages carry no data at all, so nothing private
// travels on the public channels. Screens also poll, so they keep working
// when realtime is off (offline mode) or the message is missed.
import { keyHeaders, publishableKey, secretKey, supabaseUrl } from './supabase-keys';

export const topic = {
  emergency: (code: string) => `obhoy-e-${code}`,
  hospital: (id: string) => `obhoy-h-${id}`,
  radar: () => 'obhoy-radar',
};

export function realtimeEnabled(): boolean {
  return process.env.OBHOY_REALTIME !== 'off' && Boolean(supabaseUrl() && publishableKey());
}

/** What the browser needs to listen (the publishable key is public by design; RLS blocks every table). */
export function realtimeClientConfig(): { url: string; anonKey: string } | null {
  return realtimeEnabled() ? { url: supabaseUrl()!, anonKey: publishableKey()! } : null;
}

export async function broadcast(topics: string[]): Promise<void> {
  const key = secretKey();
  if (!realtimeEnabled() || !key || topics.length === 0) return;
  try {
    await fetch(`${supabaseUrl()}/realtime/v1/api/broadcast`, {
      method: 'POST',
      headers: { ...keyHeaders(key), 'content-type': 'application/json' },
      body: JSON.stringify({ messages: [...new Set(topics)].map((t) => ({ topic: t, event: 'changed', payload: {} })) }),
      signal: AbortSignal.timeout(1500),
    });
  } catch {
    // Polling will pick the change up.
  }
}

/** Topics to wake after a database change that returned {code, hospitals}. */
export function topicsFor(change: { code?: string; hospitals?: unknown } | null | undefined): string[] {
  if (!change) return [];
  const out = [topic.radar()];
  if (change.code) out.push(topic.emergency(change.code));
  if (Array.isArray(change.hospitals)) for (const h of change.hospitals) if (typeof h === 'string') out.push(topic.hospital(h));
  return out;
}
