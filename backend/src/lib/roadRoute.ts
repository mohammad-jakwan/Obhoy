/**
 * A road route between the patient's place and a hospital, from the free OSRM
 * demo server (router.project-osrm.org). Called only from the backend, with a
 * 4-second timeout, and cached per case and hospital, so a desk reopening a
 * case never asks again. The time is OSRM's driving estimate: no traffic.
 *
 * Only the two points are sent (no case, name or phone). When OSRM fails or is
 * slow, the answer is null and the maps draw a dashed straight line instead.
 */
export type LatLng = { lat: number; lng: number };
export type RoadRoute = {
  /** [lat, lng] pairs along the road, start to end. */
  points: [number, number][];
  km: number;
  minutes: number;
  source: "osrm";
};

type Fetch = (url: string, init: { signal: AbortSignal; headers: Record<string, string> }) => Promise<{ ok: boolean; json(): Promise<unknown> }>;

export interface RoadRouterOptions {
  fetch?: Fetch;
  baseUrl?: string;
  timeoutMs?: number;
  /** How long a failure is remembered before OSRM is tried again. */
  retryAfterMs?: number;
  now?: () => number;
  maxEntries?: number;
}

type Entry = { route: RoadRoute | null; at: number };

const inBangladesh = (p: LatLng) => p.lat >= 20 && p.lat <= 27 && p.lng >= 87 && p.lng <= 93;

export class RoadRouter {
  private readonly fetch: Fetch;
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly retryAfterMs: number;
  private readonly now: () => number;
  private readonly maxEntries: number;
  private readonly cache = new Map<string, Entry>();
  private readonly pending = new Map<string, Promise<RoadRoute | null>>();

  constructor(opts: RoadRouterOptions = {}) {
    this.fetch = opts.fetch ?? ((url, init) => globalThis.fetch(url, init));
    this.baseUrl = (opts.baseUrl ?? "https://router.project-osrm.org").replace(/\/$/, "");
    this.timeoutMs = opts.timeoutMs ?? 4000;
    this.retryAfterMs = opts.retryAfterMs ?? 60_000;
    this.now = opts.now ?? Date.now;
    this.maxEntries = opts.maxEntries ?? 2000;
  }

  /** The route for this case and hospital: cached; null when OSRM can't give one. */
  async route(key: string, from: LatLng, to: LatLng): Promise<RoadRoute | null> {
    const hit = this.cache.get(key);
    if (hit && (hit.route || this.now() - hit.at < this.retryAfterMs)) return hit.route;
    const running = this.pending.get(key);
    if (running) return running;
    const job = this.ask(from, to)
      .then((route) => {
        // A failure is remembered briefly, so a desk polling the case doesn't hammer OSRM.
        this.remember(key, route);
        return route;
      })
      .finally(() => this.pending.delete(key));
    this.pending.set(key, job);
    return job;
  }

  private remember(key: string, route: RoadRoute | null) {
    this.cache.delete(key);
    this.cache.set(key, { route, at: this.now() });
    while (this.cache.size > this.maxEntries) this.cache.delete(this.cache.keys().next().value!);
  }

  private async ask(from: LatLng, to: LatLng): Promise<RoadRoute | null> {
    if (!inBangladesh(from) || !inBangladesh(to)) return null;
    const pair = (p: LatLng) => `${p.lng.toFixed(5)},${p.lat.toFixed(5)}`;
    const url = `${this.baseUrl}/route/v1/driving/${pair(from)};${pair(to)}?overview=full&geometries=geojson&alternatives=false&steps=false`;
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), this.timeoutMs);
    try {
      const res = await this.fetch(url, { signal: ctl.signal, headers: { "user-agent": "obhoy-demo/1.0", accept: "application/json" } });
      if (!res.ok) return null;
      return parseOsrm(await res.json());
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }
}

/** OSRM's answer, checked: a route with at least two points, or null. */
export function parseOsrm(body: unknown): RoadRoute | null {
  const b = body as { code?: unknown; routes?: { distance?: unknown; duration?: unknown; geometry?: { coordinates?: unknown } }[] } | null;
  if (!b || b.code !== "Ok" || !Array.isArray(b.routes) || !b.routes[0]) return null;
  const r = b.routes[0];
  const coords = r.geometry?.coordinates;
  if (typeof r.distance !== "number" || typeof r.duration !== "number" || !Array.isArray(coords) || coords.length < 2) return null;
  const points: [number, number][] = [];
  for (const c of coords) {
    if (!Array.isArray(c) || typeof c[0] !== "number" || typeof c[1] !== "number") return null;
    points.push([c[1], c[0]]);
  }
  return { points, km: Math.round(r.distance / 100) / 10, minutes: Math.max(1, Math.round(r.duration / 60)), source: "osrm" };
}
