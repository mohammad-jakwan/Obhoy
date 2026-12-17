import { Router } from "express";
import { z } from "zod";
import { BLOOD_FROM_LABEL, DANGER_QUESTIONS, EMERGENCY_TYPES, assessDanger } from "../lib/catalog.js";
import type { CaseService } from "../cases/service.js";
import { CaseLimiter, type CaseLimitHit } from "../cases/caseLimiter.js";
import { HttpError, param } from "../http.js";

const BLOOD_LABELS = Object.keys(BLOOD_FROM_LABEL) as [string, ...string[]];

const CreateCase = z
  .object({
    type: z.enum(EMERGENCY_TYPES),
    lang: z.enum(["bn", "en"]),
    /** Danger answers, e.g. {"maternal.bleeding": true}. A missing question is "not answered". */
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
  })
  .refine((b) => Object.keys(b.danger).every((k) => DANGER_QUESTIONS[b.type].some((q) => q.id === k)), {
    message: "Danger answers must be questions of the chosen type",
    path: ["danger"],
  });

const AssessBody = z.object({
  /** The tile the family tapped, if any. */
  type: z.enum(EMERGENCY_TYPES).optional(),
  /** What the family typed or said. */
  text: z.string().trim().max(1000).optional(),
  danger: z.record(z.string(), z.boolean()).default({}),
});

const BN_DIGITS = "০১২৩৪৫৬৭৮৯";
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

export function caseRoutes(service: CaseService, limiter = new CaseLimiter()): Router {
  const r = Router();

  /**
   * A family sends a case. No login: the answer holds the random case code,
   * the only way to read the case afterwards. Round 1 is asked at once.
   * At most 3 cases per phone and 10 per IP an hour, except red cases.
   */
  r.post("/", async (req, res) => {
    const b = CreateCase.parse(req.body);
    const ip = req.ip ?? "unknown";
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
      res.status(201).json(out);
    } catch (err) {
      limiter.forget(b.phone, ip, counted); // not saved: doesn't count
      throw err;
    }
  });

  /**
   * Help screen 2, before sending: the type, its danger questions, the level
   * and why. Today the type is the tile's (or "other" for words alone) and the
   * only reading of the words is the danger-word safety net.
   * AI HOOK: the OpenRouter step goes here. It may suggest the type and the
   * urgency and fill `ai`, but the level stays this rule: the danger answers
   * and the danger words decide red, never the AI alone.
   */
  r.post("/assess", (req, res) => {
    const b = AssessBody.parse(req.body);
    const type = b.type ?? "other";
    const danger = Object.fromEntries(Object.entries(b.danger).filter(([k]) => DANGER_QUESTIONS[type].some((q) => q.id === k)));
    const a = assessDanger(type, danger, b.text);
    res.json({
      type,
      typeSource: b.type ? "tile" : "default",
      ai: null,
      level: a.level,
      red: a.red,
      bleeding: a.bleeding,
      dangerWords: a.dangerWords,
      yes: a.yes,
      unanswered: a.unanswered,
      questions: DANGER_QUESTIONS[type].map((q) => ({ id: q.id, bleeding: !!q.bleeding })),
    });
  });

  /** Live status for the family. A wrong and a malformed code get the same 404. */
  r.get("/:code", async (req, res) => {
    res.json(await service.familyStatus(param(req.params.code)));
  });

  return r;
}
