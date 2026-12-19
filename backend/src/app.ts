import cors from "cors";
import express from "express";
import type { PrismaClient } from "./generated/prisma/client.js";
import { config } from "./config.js";
import { errorHandler } from "./http.js";
import { LoginLimiter } from "./auth/loginLimiter.js";
import { requireAuth, requireRole } from "./auth/middleware.js";
import { authRoutes } from "./routes/auth.js";
import { caseRoutes, REQUEST_LIMIT, type RequestLimit } from "./routes/cases.js";
import { triageRoutes } from "./routes/triage.js";
import { RoadRouter } from "./lib/roadRoute.js";
import { FirstAid } from "./firstAid/firstAid.js";
import { radarRoutes } from "./routes/radar.js";
import { placeRoutes } from "./routes/places.js";
import { CaseService } from "./cases/service.js";
import { CaseLimiter } from "./cases/caseLimiter.js";

export interface AppDeps {
  /** Radar shows the fictional demo hospitals and history (RADAR_DEMO=1 unless given). */
  radarDemo?: boolean;
  prisma: PrismaClient;
  limiter?: LoginLimiter;
  /** The case flow; pass one with a socket notifier (server) or a test clock (tests). */
  cases?: CaseService;
  /** Limits on sending cases (3 per phone, 10 per IP an hour unless given). */
  caseLimiter?: CaseLimiter;
  /** Requests per IP on /cases/assess and POST /cases (20 a minute unless given). */
  requestLimit?: RequestLimit;
  /** Road routes from OSRM (tests pass one with a fake fetch). */
  roads?: RoadRouter;
  /** First-aid cards (tests pass one with fake LLMs). */
  firstAid?: FirstAid;
  /** Cards on Help (FIRST_AID_ENABLED=1 unless given); off: the endpoint gives no card. */
  firstAidEnabled?: boolean;
}

/**
 * The HTTP API. The frontend runs on another domain, so staff send their
 * token as `Authorization: Bearer <jwt>` (no cookies).
 *
 *   POST /auth/login                       staff and admin
 *   POST /cases                            family, no login: returns the case code
 *   POST /cases/assess                     family, before sending: level, questions, danger words
 *   GET  /cases/:code                      family, the code is the key
 *   GET  /cases/:code/route                family, after an accept: the road route (shared with the desk)
 *   GET  /cases/:code/first-aid?lang=      family: the first-aid card (2 or 3 steps, call-999 line, disclaimer); null when FIRST_AID_ENABLED isn't 1
 *   GET  /places/areas                     family: areas to pick by hand
 *   /triage/...                            HOSPITAL_STAFF (own hospital); ADMIN only /me and stock (read),
 *                                          never a request, case or family detail
 *     GET  /triage/me                     who is signed in, and their hospital
 *     GET  /triage/desk                   staff: their hospital's beds, doctors, equipment, blood, prices, today
 *     PUT  /triage/hospitals/:id/beds     staff: set free beds per unit (Radar is told)
 *     POST /triage/requests/:id/accept|redirect|arrived|read|blood   staff of that hospital
 *     GET  /triage/requests/:id/route     staff: the road route from the patient (OSRM, cached, or null)
 *   /radar/...                             ADMIN (health planners)
 *     GET  /radar/overview                ICU beds short, coverage, couldn't place, support, alerts
 *     GET  /radar/hospitals               every hospital's ICU beds and reporting
 *     GET  /radar/live                    open cases by district (5 or more; the rest as "others")
 *     GET  /radar/districts/:id/hospitals one district's hospitals
 *     POST /radar/mass-casualty           raise an alert: rings the district's desks
 *     POST /radar/mass-casualty/:id/end   end it
 */
export function createApp({
  prisma,
  limiter = new LoginLimiter(),
  cases = new CaseService(prisma, { demoMode: config.demoMode }),
  caseLimiter = new CaseLimiter({ perIp: config.caseLimitPerIp, perPhone: config.caseLimitPerPhone }),
  requestLimit = { ...REQUEST_LIMIT, limit: config.requestLimitPerMin },
  radarDemo = config.radarDemo,
  roads = new RoadRouter(),
  firstAid = new FirstAid(),
  firstAidEnabled = config.firstAidEnabled,
}: AppDeps) {
  const app = express();
  // Behind a proxy (Render, Railway ...) req.ip must be the caller, not the proxy.
  if (config.trustProxy) app.set("trust proxy", config.trustProxy);
  app.use(cors({ origin: config.frontendOrigins }));
  app.use(express.json({ limit: "50kb" }));

  app.get("/health", (_req, res) => {
    res.json({ ok: true, service: "obhoy-backend" });
  });

  app.use("/auth", authRoutes(prisma, limiter));
  app.use("/cases", caseRoutes(cases, caseLimiter, requestLimit, roads, firstAidEnabled ? firstAid : null));
  app.use("/places", placeRoutes(prisma));
  app.use("/triage", requireAuth(prisma), requireRole("HOSPITAL_STAFF", "ADMIN"), triageRoutes(prisma, cases, roads));
  app.use("/radar", requireAuth(prisma), requireRole("ADMIN"), radarRoutes(prisma, cases.notifier, { demo: radarDemo }));

  app.use((_req, res) => {
    res.status(404).json({ error: "Not found" });
  });
  app.use(errorHandler);
  return app;
}
