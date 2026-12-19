import { Router, type Request } from "express";
import { RoadRouter } from "../lib/roadRoute.js";
import { FirstAid } from "../firstAid/firstAid.js";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { BLOOD_FROM_LABEL, DANGER_NOW, DANGER_QUESTIONS, EMERGENCY_TYPES, assessDanger } from "../lib/catalog.js";
import type { CaseService } from "../cases/service.js";
import { CaseLimiter, type CaseLimitHit } from "../cases/caseLimiter.js";
import { HttpError, param } from "../http.js";

const BLOOD_LABELS = Object.keys(BLOOD_FROM_LABEL) as [string, ...string[]];

const CreateCase = z
  .object({
    type: z.enum(EMERGENCY_TYPES),
    lang: z.enum(["bn", "en"]),
    /**
     * Danger answers, e.g. {"maternal.bleeding": true}. A missing question is "not answered".
     * "words.now" is the answer to the right-now question asked after a danger word.
     */
    danger: z.record(z.string(), z.boolean()).default({}),
    /** "A+" ... "O-" or "unknown"; only used when a bleeding question was yes. */
    bloodGroup: z.enum(BLOOD_LABELS).optional(),
    freeText: z.string().trim().max(1000).optional(),
    lat: z.number().min(20).max(27),
    lng: z.number().min(87).max(93),
    areaId: z.string().max(50).optional(),
    /** A real mobile number, or the made-up 0100 demo range. */
    phone: z.string().regex(/^(01[3-9]\d{8}|0100\d{7})$/).optional(),
    /** The family agreed to share the phone with the hospitals asked. */
    consent: z.literal(true),
    /** The tile the family tapped, if any: the server works out how the type was chosen. */
    tile: z.enum(EMERGENCY_TYPES).optional(),
    /** Help said "This may not be an emergency" and the family chose a hospital anyway. */
    askedForHospital: z.boolean().optional(),
    /** Help's random id for this Send: the same id again returns the first case (a resend). */
    sendId: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/).optional(),
  })
  .refine((b) => Object.keys(b.danger).every((k) => k === DANGER_NOW || DANGER_QUESTIONS[b.type].some((q) => q.id === k)), {
    message: "Danger answers must be questions of the chosen type",
    path: ["danger"],
  });

const AssessBody = z.object({
  /** The tile the family tapped, if any. */
  type: z.enum(EMERGENCY_TYPES).optional(),
  lang: z.enum(["bn", "en"]).default("bn"),
  /** What the family typed or said. */
  text: z.string().trim().max(1000).optional(),
  danger: z.record(z.string(), z.boolean()).default({}),
  /** Already red without the AI? Answer at once; the screen asks again for the AI's line. */
  redFirst: z.boolean().default(false),
});

const CalmBody = z.object({
  choice: z.enum(["helpline", "clinic"]),
  type: z.enum(EMERGENCY_TYPES),
  lang: z.enum(["bn", "en"]),
  lat: z.number().min(20).max(27).optional(),
  lng: z.number().min(87).max(93).optional(),
  areaId: z.string().max(50).optional(),
});

const GroupAnswer = z.object({ group: z.enum(BLOOD_LABELS) });
const LiveBody = z.object({
  lat: z.number().min(20).max(27),
  lng: z.number().min(87).max(93),
  accuracy: z.number().min(0).max(100_000).optional(),
});

const BN_DIGITS ="০১২৩৪৫৬৭৮৯";
const bnNumber = (n: number) => String(n).replace(/\d/g, (d) => BN_DIGITS[Number(d)]!);

/** The 429 a family sees when a case limit is hit, in both languages. */
function limitError(hit: CaseLimitHit): HttpError {
  const minutes = Math.max(1, Math.ceil(hit.retryAfterMs / 60_000));
  const en =
    (hit.by === "phone" ? "Too many cases from this phone number." : "Too many cases from this network.") +
    ` Try again in ${minutes} minute${minutes === 1 ? "" : "s"}. If someone is in danger now, call 999.`;
  const bn =
    (hit.by === "phone" ? "এই ফোন নম্বর থেকে অনেক বেশি অনুরোধ পাঠানো হয়েছে।" : "এই নেটওয়ার্ক থেকে অনেক বেশি অনুরোধ পাঠানো হয়েছে।") +
    ` ${bnNumber(minutes)} মিনিট পরে আবার চেষ্টা করুন। কেউ এখনই বিপদে থাকলে ৯৯৯-এ কল করুন।`;
  return new HttpError(429, en, { errorBn: bn, limit: hit.by, retryAfterSeconds: Math.ceil(hit.retryAfterMs / 1000) });
}

export interface RequestLimit {
  windowMs: number;
  limit: number;
}

/**
 * POST /cases/assess and POST /cases: 20 a minute per IP each by default; the
 * server sets it from REQUEST_LIMIT_PER_MIN (TRUST_PROXY makes req.ip the caller's).
 */
export const REQUEST_LIMIT: RequestLimit = { windowMs: 60_000, limit: 20 };

const isRedCase = (req: Request) => {
  const b = CreateCase.safeParse(req.body);
  return b.success && assessDanger(b.data.type, b.data.danger, b.data.freeText).red;
};

const FirstAidLang = z.enum(["en", "bn"]);

export function caseRoutes(service: CaseService, limiter = new CaseLimiter(), requestLimit: RequestLimit = REQUEST_LIMIT, roads: RoadRouter = new RoadRouter(), firstAid: FirstAid | null = new FirstAid()): Router {
  const r = Router();
  const common = { ...requestLimit, standardHeaders: "draft-8", legacyHeaders: false } as const;

  // Over the limit, screen 2 still answers, just without asking any AI: the
  // tile's type, the questions and the danger words, so the family can go on.
  const assessLimit = rateLimit({
    ...common,
    handler: (_req, res, next) => {
      res.locals.aiLimited = true;
      next();
    },
  });

  // Sending: 20 a minute per IP, never for a red case.
  const sendLimit = rateLimit({
    ...common,
    skip: isRedCase,
    handler: (_req, res, next, options) => {
      const seconds = Math.ceil(options.windowMs / 1000);
      res.setHeader("Retry-After", seconds);
      next(
        new HttpError(429, "Too many requests from this network. Try again in a minute. If someone is in danger now, call 999.", {
          errorBn: "এই নেটওয়ার্ক থেকে অনেক বেশি অনুরোধ এসেছে। এক মিনিট পরে আবার চেষ্টা করুন। কেউ এখনই বিপদে থাকলে ৯৯৯-এ কল করুন।",
          limit: "rate",
          retryAfterSeconds: seconds,
        }),
      );
    },
  });

  /**
   * A family sends a case. No login: the answer holds the random case code,
   * the only way to read the case afterwards. Round 1 is asked at once.
   * Cases per phone and per IP an hour, and requests per IP a minute, are
   * capped (config.ts: CASE_LIMIT_PER_*, REQUEST_LIMIT_PER_MIN), except red cases.
   */
  r.post("/", sendLimit, async (req, res) => {
    const b = CreateCase.parse(req.body);
    const ip = req.ip ?? "unknown";
    // A resend (same sendId: the first answer was lost) gets the first case back, before any limit.
    const resent = await service.resentCase(b);
    if (resent) {
      res.status(200).json({ ...resent, again: true });
      return;
    }
    // Never refuse a red case: a danger answer is yes, or the family's words hold a danger word.
    if (!assessDanger(b.type, b.danger, b.freeText).red) {
      const hit = limiter.check(b.phone, ip);
      if (hit) {
        res.setHeader("Retry-After", Math.ceil(hit.retryAfterMs / 1000));
        throw limitError(hit);
      }
    }
    const counted = limiter.record(b.phone, ip);
    try {
      const out = await service.create({ ...b, bloodGroup: b.bloodGroup ? BLOOD_FROM_LABEL[b.bloodGroup] : undefined });
      // A resend of a case already open gets that case back and doesn't count again.
      if (out.again) limiter.forget(b.phone, ip, counted);
      res.status(out.again ? 200 : 201).json(out);
    } catch (err) {
      limiter.forget(b.phone, ip, counted); // not saved: doesn't count
      throw err;
    }
  });

  /**
   * Help screen 2, before sending: the type, its danger questions, the level
   * and why, with the AI's reading of the family's words (src/ai) when there
   * are words. The danger answers and danger words decide red, never the AI.
   */
  r.post("/assess", assessLimit, async (req, res) => {
    const b = AssessBody.parse(req.body);
    res.json(await service.assess({ ...b, aiAllowed: res.locals.aiLimited !== true }));
  });

  /**
   * A calm case went to the 16263 helpline or a clinic instead of a hospital:
   * counted for Radar. No login, 20 a minute per IP, nothing personal kept.
   */
  const calmLimit = rateLimit({ ...common });
  r.post("/calm", calmLimit, async (req, res) => {
    const b = CalmBody.parse(req.body);
    res.status(201).json(await service.recordCalm(b));
  });

  /** The family answers a hospital's ask for the blood group ("A+" ... "O-" or "unknown"). */
  const answerLimit = rateLimit({ ...common });
  r.post("/:code/blood-group", answerLimit, async (req, res) => {
    const b = GroupAnswer.parse(req.body);
    res.json(await service.answerBloodGroup(param(req.params.code), BLOOD_FROM_LABEL[b.group]!));
  });

  /** The family answers the hospital's ask for blood donors: coming, or none found. */
  r.post("/:code/donors", answerLimit, async (req, res) => {
    const b = z.object({ answer: z.enum(["coming", "none"]) }).parse(req.body);
    res.json(await service.answerDonors(param(req.params.code), b.answer));
  });

  /**
   * The phone's live GPS point while the case is open, about every 10 seconds.
   * Its own limit: 30 a minute per IP (a family sends 6).
   */
  const liveLimit = rateLimit({ ...common, limit: 30 });
  r.post("/:code/location", liveLimit, async (req, res) => {
    res.json(await service.updateLocation(param(req.params.code), LiveBody.parse(req.body)));
  });

  /**
   * The family cancels the request (Help asks "Are you sure?" first). Its own
   * limit, so the map, first-aid and blood-group calls can never use it up.
   */
  const cancelLimit = rateLimit({ ...common });
  r.post("/:code/cancel", cancelLimit, async (req, res) => {
    res.json(await service.cancel(param(req.params.code)));
  });

  /**
   * The road route to the hospital that accepted (OSRM, cached per case, shared
   * with the desk), for Help's map and the demo ambulance. route null: no road
   * route, draw a straight line.
   */
  r.get("/:code/route", answerLimit, async (req, res) => {
    const ends = await service.routeEnds(param(req.params.code));
    res.json({ route: await roads.route(ends.key, ends.from, ends.to) });
  });

  /**
   * The first-aid card for the case while hospitals are asked (src/firstAid):
   * 2 or 3 Do steps from the matching card, the call-999 line and the
   * disclaimer, in Bangla or English. Cached per case and language.
   * card null: cards are switched off (FIRST_AID_ENABLED isn't "1"), show the tip.
   */
  r.get("/:code/first-aid", answerLimit, async (req, res) => {
    const lang = FirstAidLang.parse(req.query.lang ?? "en");
    const input = await service.firstAidInput(param(req.params.code));
    res.json({ card: firstAid ? await firstAid.forCase(input, lang) : null });
  });

  /** Live status for the family. A wrong and a malformed code get the same 404. */
  r.get("/:code", async (req, res) => {
    res.json(await service.familyStatus(param(req.params.code)));
  });

  return r;
}
