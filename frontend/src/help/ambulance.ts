// The demo ambulance: a SIMULATED trip from the family's place to the hospital
// that accepted, along the road route (or a straight line without one). No
// real ambulance is called. Help and the desk both work it out from the same
// accept time and route, so they show the same point without asking the server.
export type RoadRoute = { points: [number, number][]; km: number; minutes: number; source: "osrm" };

/** The demo plays the trip sped up: never under 1 minute, never over 3. */
export const DEMO_TRIP_MIN_MS = 60_000;
export const DEMO_TRIP_MAX_MS = 180_000;

export function demoTripMs(minutes: number | null | undefined): number {
  const real = (minutes ?? 10) * 60_000;
  return Math.min(DEMO_TRIP_MAX_MS, Math.max(DEMO_TRIP_MIN_MS, real));
}

/** Rough metres between two [lat, lng] points (fine inside a city). */
function metres(a: [number, number], b: [number, number]): number {
  const k = Math.PI / 180;
  const x = (b[1] - a[1]) * k * Math.cos(((a[0] + b[0]) / 2) * k);
  const y = (b[0] - a[0]) * k;
  return Math.sqrt(x * x + y * y) * 6_371_000;
}

export type AmbulanceSpot = { point: [number, number]; fraction: number; leftMs: number; done: boolean };

/** Where the demo ambulance is at `nowMs`, having left at `startMs`. */
export function ambulanceAt(points: [number, number][], startMs: number, nowMs: number, tripMs: number): AmbulanceSpot | null {
  if (points.length < 2 || !Number.isFinite(startMs)) return null;
  const fraction = Math.min(1, Math.max(0, (nowMs - startMs) / tripMs));
  const legs = points.slice(1).map((p, i) => metres(points[i]!, p));
  const total = legs.reduce((n, d) => n + d, 0);
  let want = total * fraction;
  let point = points[points.length - 1]!;
  for (let i = 0; i < legs.length; i++) {
    const d = legs[i]!;
    if (want <= d || i === legs.length - 1) {
      const t = d > 0 ? Math.min(1, want / d) : 1;
      const a = points[i]!;
      const b = points[i + 1]!;
      point = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      break;
    }
    want -= d;
  }
  return { point, fraction, leftMs: Math.max(0, Math.round(tripMs * (1 - fraction))), done: fraction >= 1 };
}

/** The ambulance mark for Leaflet: a white tile with a red cross and a DEMO tag. */
export const AMBULANCE_HTML =
  '<div class="obhoy-amb" aria-hidden="true"><svg viewBox="0 0 24 24" width="16" height="16"><rect x="9.5" y="4" width="5" height="16" rx="1" fill="#C0141C"/><rect x="4" y="9.5" width="16" height="5" rx="1" fill="#C0141C"/></svg><span>DEMO</span></div>';
