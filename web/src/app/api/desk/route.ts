// Obhoy Triage API. Every call is for the signed-in hospital only; the
// hospital comes from the signed cookie, never from the request.
import { rpc } from '@/lib/db';
import { broadcast, topic, topicsFor } from '@/lib/realtime';
import { currentSession } from '@/lib/session';
import { broadcastTicks, failure, json, sameOrigin } from '@/lib/server';
import type { DeskView } from '@/lib/types';

async function hospitalId() {
  const s = await currentSession();
  return s?.role === 'triage' && s.hospital_id ? s.hospital_id : null;
}

export async function GET() {
  const hid = await hospitalId();
  if (!hid) return json({ ok: false, error: 'signed_out' }, 401);
  try {
    const view = await rpc<DeskView>('api_desk_view', { hospital_id: hid });
    await broadcastTicks(view.ticked);
    return json(view);
  } catch (err) {
    return failure(err);
  }
}

export async function POST(req: Request) {
  if (!sameOrigin(req)) return json({ ok: false }, 403);
  const hid = await hospitalId();
  if (!hid) return json({ ok: false, error: 'signed_out' }, 401);
  try {
    const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const requestId = typeof b.requestId === 'string' && /^[0-9a-f-]{36}$/.test(b.requestId) ? b.requestId : null;
    let res: { ok: boolean; code?: string; hospitals?: string[]; error?: string };
    switch (b.action) {
      case 'accept':
        if (!requestId) return json({ ok: false, error: 'not_found' }, 400);
        res = await rpc('api_desk_accept', { hospital_id: hid, request_id: requestId, doctor_name: String(b.doctorName ?? '') });
        break;
      case 'redirect':
        if (!requestId) return json({ ok: false, error: 'not_found' }, 400);
        res = await rpc('api_desk_redirect', { hospital_id: hid, request_id: requestId, reason: String(b.reason ?? '') });
        break;
      case 'arrived':
        if (!requestId) return json({ ok: false, error: 'not_found' }, 400);
        res = await rpc('api_desk_arrived', { hospital_id: hid, request_id: requestId });
        break;
      case 'update': {
        const pick = (k: string) => (Array.isArray(b[k]) ? (b[k] as unknown[]).slice(0, 50) : []);
        const load = typeof b.er_load === 'number' && b.er_load >= 0 && b.er_load <= 1 ? b.er_load : undefined;
        res = await rpc('api_desk_update', {
          hospital_id: hid,
          units: pick('units'),
          staff: pick('staff'),
          equipment: pick('equipment'),
          blood: pick('blood'),
          prices: pick('prices'),
          ...(load !== undefined ? { er_load: load } : {}),
          ...(typeof b.prices_published === 'boolean' ? { prices_published: b.prices_published } : {}),
        });
        await broadcast([topic.hospital(hid), topic.radar()]);
        return json(res, res.ok ? 200 : 400);
      }
      default:
        return json({ ok: false, error: 'action' }, 400);
    }
    if (res.ok) await broadcast(topicsFor(res));
    return json(res, res.ok ? 200 : 409);
  } catch (err) {
    return failure(err);
  }
}
