import { Router } from "express";
import { z } from "zod";
import { BLOOD_FROM_LABEL, DANGER_QUESTIONS, EMERGENCY_TYPES } from "../lib/catalog.js";
import type { CaseService } from "../cases/service.js";
import { param } from "../http.js";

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

export function caseRoutes(service: CaseService): Router {
  const r = Router();

  /**
   * A family sends a case. No login: the answer holds the random case code,
   * the only way to read the case afterwards. Round 1 is asked at once.
   */
  r.post("/", async (req, res) => {
    const b = CreateCase.parse(req.body);
    const out = await service.create({ ...b, bloodGroup: b.bloodGroup ? BLOOD_FROM_LABEL[b.bloodGroup] : undefined });
    res.status(201).json(out);
  });

  /** Live status for the family. A wrong and a malformed code get the same 404. */
  r.get("/:code", async (req, res) => {
    res.json(await service.familyStatus(param(req.params.code)));
  });

  return r;
}
