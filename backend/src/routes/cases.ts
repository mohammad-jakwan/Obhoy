import { randomBytes } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import type { PrismaClient } from "../generated/prisma/client.js";
import { HttpError } from "../http.js";
import { config } from "../config.js";

const EMERGENCY_TYPES = ["maternal", "injury", "child", "heart", "stroke", "burns", "dengue", "snakebite", "poisoning", "other"] as const;
const BLOOD = { "A+": "A_POS", "A-": "A_NEG", "B+": "B_POS", "B-": "B_NEG", "AB+": "AB_POS", "AB-": "AB_NEG", "O+": "O_POS", "O-": "O_NEG", unknown: "unknown" } as const;

/** The case code is the family's only key to the case: 96 random bits. */
export function newCaseCode(): string {
  return randomBytes(12).toString("base64url");
}
const CODE_RE = /^[A-Za-z0-9_-]{16}$/;

const CreateCase = z
  .object({
    type: z.enum(EMERGENCY_TYPES),
    lang: z.enum(["bn", "en"]),
    /** Danger answers, e.g. {"maternal.bleeding": true}. */
    danger: z.record(z.string().regex(/^[a-z]+\.[a-z_]+$/), z.boolean()).default({}),
    bloodGroup: z.enum(Object.keys(BLOOD) as [keyof typeof BLOOD, ...(keyof typeof BLOOD)[]]).optional(),
    freeText: z.string().trim().max(1000).optional(),
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
    areaId: z.string().max(50).optional(),
    /** A real mobile number, or the made-up 0100 demo range. */
    phone: z.string().regex(/^(01[3-9]\d{8}|0100\d{7})$/).optional(),
    /** The family agreed to share the phone with the hospitals asked. */
    consent: z.literal(true),
  })
  .refine((b) => Object.keys(b.danger).every((k) => k.startsWith(`${b.type}.`)), {
    message: "Danger answers must belong to the chosen type",
    path: ["danger"],
  });

export function caseRoutes(prisma: PrismaClient): Router {
  const r = Router();

  /**
   * A family sends a case. No login: the answer holds the random case code,
   * which is the only way to read the case afterwards.
   * Matching (plan, rounds, requests) is added by the matching step.
   */
  r.post("/", async (req, res) => {
    const b = CreateCase.parse(req.body);
    const yes = Object.entries(b.danger).filter(([, v]) => v).map(([k]) => k);
    const bleeding = yes.some((k) => k.endsWith(".bleeding"));
    let districtId: string | null = null;
    if (b.areaId) {
      const area = await prisma.area.findUnique({ where: { id: b.areaId } });
      if (!area) throw new HttpError(400, "Unknown area");
      districtId = area.districtId;
    }

    const c = await prisma.case.create({
      data: {
        code: newCaseCode(),
        lang: b.lang,
        type: b.type,
        typeSource: "tile",
        danger: b.danger,
        red: yes.length > 0,
        bleeding,
        bloodGroup: bleeding && b.bloodGroup ? BLOOD[b.bloodGroup] : null,
        freeText: b.freeText ?? null,
        areaId: b.areaId ?? null,
        districtId,
        lat: b.lat,
        lng: b.lng,
        phone: b.phone ?? null,
        consentAt: new Date(),
        demoMode: config.demoMode,
        roundSeconds: config.demoMode ? 20 : 180,
        status: "asking",
        timeline: { create: { kind: "created", data: { red: yes.length > 0 } } },
      },
    });
    res.status(201).json({ code: c.code, status: c.status, red: c.red });
  });

  /** Live status for the family. Only the right code opens it. */
  r.get("/:code", async (req, res) => {
    const code = req.params.code;
    const c = CODE_RE.test(code)
      ? await prisma.case.findUnique({
          where: { code },
          include: {
            acceptedHospital: { select: { id: true, nameBn: true, nameEn: true, phone: true, addressBn: true, addressEn: true, lat: true, lng: true } },
            requests: {
              orderBy: [{ round: "asc" }, { rank: "asc" }],
              select: { round: true, status: true, hospital: { select: { nameBn: true, nameEn: true } } },
            },
          },
        })
      : null;
    // Same answer for a malformed code and a wrong one.
    if (!c) throw new HttpError(404, "No case with this code");

    res.json({
      code: c.code,
      createdAt: c.createdAt,
      type: c.type,
      red: c.red,
      status: c.status,
      match: c.match,
      round: c.round,
      roundDeadline: c.roundDeadline,
      asked: c.requests.map((q) => ({ round: q.round, status: q.status, hospital: q.hospital })),
      accepted: c.acceptedHospital
        ? { hospital: c.acceptedHospital, doctorName: c.doctorName, unit: c.acceptedUnit, holdUntil: c.holdUntil }
        : null,
      arrivedAt: c.arrivedAt,
      nearestEr: c.nearestEr,
    });
  });

  return r;
}
