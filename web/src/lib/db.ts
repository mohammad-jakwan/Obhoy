// The server's only door to the database: call an api_* SQL function.
// Supabase (PostgREST) and offline mode's local stand-in answer the same way.
// Uses the secret (service-role) key, so this file must only ever run on the server.
import { keyHeaders, secretKey, supabaseUrl } from './supabase-keys';

export class DbError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

export function dbConfigured(): boolean {
  return Boolean(supabaseUrl() && secretKey());
}

export async function rpc<T = Record<string, unknown>>(fn: string, p: Record<string, unknown> = {}): Promise<T> {
  if (typeof window !== 'undefined') throw new Error('rpc() is server-only');
  const url = supabaseUrl();
  const key = secretKey();
  if (!url || !key) throw new DbError('database is not configured (see web/.env.example, or run npm run offline)', 503);
  if (!/^api_[a-z_]+$/.test(fn)) throw new DbError(`not an api function: ${fn}`, 500);
  const res = await fetch(`${url}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { ...keyHeaders(key), 'content-type': 'application/json' },
    body: JSON.stringify({ p }),
    cache: 'no-store',
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) {
    let message = `database error ${res.status}`;
    try {
      const body = (await res.json()) as { message?: string };
      if (body?.message) message = body.message;
    } catch {
      /* keep the generic message */
    }
    throw new DbError(message, res.status >= 500 ? 502 : 400);
  }
  return (await res.json()) as T;
}
