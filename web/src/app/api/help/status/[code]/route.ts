// The family's live status. Reading it also moves timers forward (a round
// that ran out asks the next hospitals), and wakes the screens that changed.
import { rpc } from '@/lib/db';
import { broadcastTicks, failure, json } from '@/lib/server';
import type { FamilyView } from '@/lib/types';

export async function GET(_req: Request, ctx: { params: Promise<{ code: string }> }) {
  const { code } = await ctx.params;
  if (!/^[a-z0-9]{8,32}$/.test(code)) return json({ ok: false, error: 'not_found' }, 404);
  try {
    const view = await rpc<FamilyView | { ok: false }>('api_family_view', { code });
    if (!view.ok) return json(view, 404);
    await broadcastTicks(view.ticked);
    return json(view);
  } catch (err) {
    return failure(err);
  }
}
