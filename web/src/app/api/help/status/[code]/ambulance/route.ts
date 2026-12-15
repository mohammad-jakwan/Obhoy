// The family asks for the nearest free ambulance, or chooses another one.
import { rpc } from '@/lib/db';
import { broadcast, topic } from '@/lib/realtime';
import { failure, json, sameOrigin } from '@/lib/server';

export async function POST(req: Request, ctx: { params: Promise<{ code: string }> }) {
  if (!sameOrigin(req)) return json({ ok: false }, 403);
  const { code } = await ctx.params;
  if (!/^[a-z0-9]{8,32}$/.test(code)) return json({ ok: false, error: 'not_found' }, 404);
  try {
    const body = (await req.json().catch(() => ({}))) as { ambulanceCode?: unknown };
    const ambulanceCode = typeof body.ambulanceCode === 'string' && /^AMB-\d{2,3}$/.test(body.ambulanceCode) ? body.ambulanceCode : undefined;
    const res = await rpc<{ ok: boolean }>('api_request_ambulance', { code, ...(ambulanceCode ? { ambulance_code: ambulanceCode } : {}) });
    await broadcast([topic.emergency(code), topic.radar()]);
    return json(res, res.ok ? 200 : 409);
  } catch (err) {
    return failure(err);
  }
}
