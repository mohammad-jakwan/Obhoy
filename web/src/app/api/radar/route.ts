import { rpc } from '@/lib/db';
import { broadcast, topic } from '@/lib/realtime';
import { currentSession } from '@/lib/session';
import { failure, json, loadRadar, sameOrigin } from '@/lib/server';

async function isRadar() {
  return (await currentSession())?.role === 'radar';
}

export async function GET() {
  if (!(await isRadar())) return json({ ok: false, error: 'signed_out' }, 401);
  try {
    return json(await loadRadar());
  } catch (err) {
    return failure(err);
  }
}

export async function POST(req: Request) {
  if (!sameOrigin(req)) return json({ ok: false }, 403);
  if (!(await isRadar())) return json({ ok: false, error: 'signed_out' }, 401);
  try {
    const b = (await req.json().catch(() => ({}))) as { action?: unknown; on?: unknown };
    if (b.action !== 'demo_mode') return json({ ok: false, error: 'action' }, 400);
    const res = await rpc('api_set_demo_mode', { on: b.on === true });
    await broadcast([topic.radar()]);
    return json(res);
  } catch (err) {
    return failure(err);
  }
}
