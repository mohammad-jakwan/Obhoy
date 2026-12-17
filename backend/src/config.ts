import "dotenv/config";

function jwtSecret(): string {
  const s = process.env.JWT_SECRET;
  if (!s || s.length < 32) {
    throw new Error("JWT_SECRET must be set in backend/.env (at least 32 characters)");
  }
  return s;
}

export const config = {
  port: Number(process.env.PORT ?? 4000),
  frontendOrigin: process.env.FRONTEND_ORIGIN ?? "http://localhost:3000",
  jwtSecret: jwtSecret(),
  /** Staff and admin tokens last one shift. */
  jwtExpiresInSeconds: 12 * 60 * 60,
  /** Demo mode: 20 s rounds instead of 180 s. */
  demoMode: process.env.DEMO_MODE === "true",
  /** Proxy hops in front of the server (0 locally), so the case limit sees real IPs. */
  trustProxy: Number(process.env.TRUST_PROXY ?? 0),
};
