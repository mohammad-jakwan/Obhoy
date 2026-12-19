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
};
