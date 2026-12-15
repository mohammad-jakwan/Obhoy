// Small helpers shared by the API routes and pages (server only).
import { NextResponse } from 'next/server';
import { DbError, rpc } from './db';
import { forecastDistricts, type DailyCount } from './ai';
import { summarise, type RadarPayload } from './radar';
import { broadcast, topicsFor } from './realtime';
import type { RadarRaw } from './types';

export const isOffline = () => process.env.OBHOY_MODE === 'offline';

export function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { 'cache-control': 'no-store' } });
}

export function failure(err: unknown) {
  if (err instanceof DbError) {
    // Only the app's own "bad_input: ..." messages go to the browser; raw
    // database errors stay in the server log.
    if (!err.message.startsWith('bad_input:')) console.error(err);
    const message = err.message.startsWith('bad_input:') ? err.message : undefined;
    return json({ ok: false, error: 'database', ...(message ? { message } : {}) }, err.status === 400 ? 400 : 503);
  }
  console.error(err);
  return json({ ok: false, error: 'server' }, 500);
}

/** Refuse cross-site form posts: the Origin, when sent, must match the host. */
export function sameOrigin(req: Request): boolean {
  const origin = req.headers.get('origin');
  if (!origin) return true;
  try {
    return new URL(origin).host === req.headers.get('host');
  } catch {
    return false;
  }
}

/** Broadcast whatever a view's lazy timer tick changed. */
export async function broadcastTicks(ticked: unknown) {
  const list = Array.isArray(ticked) ? ticked : [ticked];
  const topics = list.flatMap((x) => (x && typeof x === 'object' && (x as { changed?: boolean }).changed ? topicsFor(x as { code?: string; hospitals?: unknown }) : []));
  if (topics.length) await broadcast(topics);
}

function dhakaDate(offsetDays = 0): string {
  const d = new Date(Date.now() + 6 * 3600 * 1000 + offsetDays * 86400 * 1000);
  return d.toISOString().slice(0, 10);
}

export async function loadRadar(): Promise<RadarPayload> {
  const raw = await rpc<RadarRaw>('api_radar_view', { days: 30 });
  await broadcastTicks((raw as unknown as { ticked?: unknown }).ticked);
  const daily: DailyCount[] = raw.daily.map((d) => ({ district_id: d.district_id, day: String(d.day).slice(0, 10), total: Number(d.total), unplaced: Number(d.unplaced) }));
  const forecast = await forecastDistricts(daily, dhakaDate(1), 7);
  return { raw: { ...raw, daily: raw.daily }, summary: summarise(raw), forecast };
}
