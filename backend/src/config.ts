import "dotenv/config";

function jwtSecret(): string {
  const s = process.env.JWT_SECRET;
  if (!s || s.length < 32) {
    throw new Error("JWT_SECRET must be set in backend/.env (at least 32 characters)");
  }
  return s;
}

/**
 * The sites allowed to call the API and open live updates: a comma-separated
 * list, e.g. "http://localhost:3000, https://obhoy.vercel.app/". Spaces and a
 * slash at the end are dropped, since a browser's Origin never has them.
 */
export function parseOrigins(value: string | undefined): string[] {
  const list = (value ?? "")
    .split(",")
    .map((o) => o.trim().replace(/\/+$/, ""))
    .filter(Boolean);
  return list.length ? [...new Set(list)] : ["http://localhost:3000"];
}

/** A whole number from the environment, or the default when unset or not a positive number. */
function positiveInt(value: string | undefined, fallback: number): number {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : fallback;
}

/**
 * Whether this server runs the 1-second timer (round time-outs, bed holds).
 * On unless TICK_ENABLED is 0, false, no or off.
 */
export function tickEnabledFrom(value: string | undefined): boolean {
  return !["0", "false", "no", "off"].includes((value ?? "").trim().toLowerCase());
}

export const config = {
  port: Number(process.env.PORT ?? 4000),
  frontendOrigins: parseOrigins(process.env.FRONTEND_ORIGIN),
  jwtSecret: jwtSecret(),
  /** Staff and admin tokens last one shift. */
  jwtExpiresInSeconds: 12 * 60 * 60,
  /** Demo mode: 20 s rounds instead of 180 s. */
  demoMode: process.env.DEMO_MODE === "true",
  /** Radar demo: adds the fictional demo hospitals and history (RADAR_DEMO=1). */
  radarDemo: process.env.RADAR_DEMO === "1",
  /** First-aid cards on Help (FIRST_AID_ENABLED=1); otherwise Help shows its one-line tip. */
  firstAidEnabled: process.env.FIRST_AID_ENABLED === "1",
  /** Proxy hops in front of the server (0 locally), so the case limit sees real IPs. */
  trustProxy: Number(process.env.TRUST_PROXY ?? 0),
  /**
   * How many cases may be sent, per hour, from one network (IP) and from one
   * phone number. A venue's Wi-Fi is one IP for everyone, so the per-IP cap is
   * high enough for a room of people trying the app. Red cases are never refused.
   */
  caseLimitPerIp: positiveInt(process.env.CASE_LIMIT_PER_IP, 40),
  caseLimitPerPhone: positiveInt(process.env.CASE_LIMIT_PER_PHONE, 3),
  /** Requests a minute from one network to each of POST /cases and /cases/assess. */
  requestLimitPerMin: positiveInt(process.env.REQUEST_LIMIT_PER_MIN, 60),
  /**
   * The round and bed-hold timer. Only one server per database should run it:
   * a second one (a laptop on the same database as the droplet) moves rounds on
   * and tells only its own sockets, so the live site sees it only on its poll.
   * Set TICK_ENABLED=0 on the laptop.
   */
  tickEnabled: tickEnabledFrom(process.env.TICK_ENABLED),
};
