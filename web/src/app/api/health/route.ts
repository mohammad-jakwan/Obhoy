// Is everything up? Used by offline mode's launcher and for Demo Day checks.
import { aiUrl } from '@/lib/ai';
import { dbConfigured, rpc } from '@/lib/db';
import { json } from '@/lib/server';
import { realtimeEnabled } from '@/lib/realtime';

export async function GET() {
  let db = false;
  let ai = false;
  if (dbConfigured()) {
    try {
      db = (await rpc<{ ok: boolean }>('api_areas')).ok === true;
    } catch {
      db = false;
    }
  }
  if (aiUrl()) {
    try {
      const r = await fetch(`${aiUrl()}/`, { signal: AbortSignal.timeout(2000), cache: 'no-store' });
      ai = r.ok && ((await r.json()) as { ok?: boolean }).ok === true;
    } catch {
      ai = false;
    }
  }
  return json({ ok: db, mode: process.env.OBHOY_MODE === 'offline' ? 'offline' : 'online', db, ai, realtime: realtimeEnabled() }, db ? 200 : 503);
}
