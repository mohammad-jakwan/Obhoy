// Optional: a scheduler can call this every minute so timers move even when
// nobody has a screen open. Screens move them too, whenever they read.
import { rpc } from '@/lib/db';
import { broadcastTicks, failure, json } from '@/lib/server';

export async function GET() {
  try {
    const res = await rpc<{ ok: boolean; ticked: unknown }>('api_tick_all');
    await broadcastTicks(res.ticked);
    return json({ ok: true, changed: Array.isArray(res.ticked) ? res.ticked.length : 0 });
  } catch (err) {
    return failure(err);
  }
}
