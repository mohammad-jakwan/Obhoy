import { Router } from "express";
import { z } from "zod";
import { CaseLevel, Unit, type BloodGroup, type Prisma, type PrismaClient } from "../generated/prisma/client.js";
import { HttpError, param } from "../http.js";
import { assertHospitalAccess, authOf, requireRole } from "../auth/middleware.js";
import { BLOOD_LABEL, DONORS, EMERGENCY_TYPES, assessDanger, checkReasons, stockLabel, type AiReading } from "../lib/catalog.js";
import { caseNeeds } from "../lib/plan.js";
import { RoadRouter } from "../lib/roadRoute.js";
import { GROUP_EVENTS, LIVE_EVENT, isMissingTable, livePoint, pendingGroupAsk, type CaseService } from "../cases/service.js";

const BLOOD_IN: Record<string, BloodGroup> = {
  "A+": "A_POS", "A-": "A_NEG", "B+": "B_POS", "B-": "B_NEG", "AB+": "AB_POS", "AB-": "AB_NEG", "O+": "O_POS", "O-": "O_NEG",
};

const BedsBody = z.object({
  units: z
    .array(z.object({ unit: z.enum(Object.values(Unit) as [Unit, ...Unit[]]), freeBeds: z.number().int().min(0).max(10_000) }))
    .min(1)
    .max(Object.values(Unit).length),
});

const StockBody = z.object({
  blood: z
    .array(z.object({ group: z.enum(Object.keys(BLOOD_IN) as [string, ...string[]]), bags: z.number().int().min(0).max(10_000) }))
    .max(8)
    .optional(),
  antivenomVials: z.number().int().min(0).max(10_000).optional(),
});
/** The doctor is optional: one of the hospital's doctors, or a typed name. */
const AcceptBody = z.object({
  doctorId: z.string().uuid().optional(),
  doctorName: z.string().trim().min(2).max(80).optional(),
});
const RedirectBody = z.object({ reason: z.string().trim().min(2).max(200) });
const ChangeBody = z.object({
  level: z.enum(Object.values(CaseLevel) as [CaseLevel, ...CaseLevel[]]),
  type: z.enum(EMERGENCY_TYPES),
  reason: z.string().trim().min(2).max(200),
});
const BloodBody = z.object({
  bags: z.number().int().min(1).max(10),
  group: z.enum(Object.keys(BLOOD_IN) as [string, ...string[]]).optional(),
});

// What a desk sees of the case. Never the case code: that is the family's key.
const CASE_FOR_DESK = {
  id: true, createdAt: true, lang: true, type: true, level: true, red: true, aiUrgency: true, danger: true, bleeding: true,
  bloodGroup: true, freeText: true, ai: true, lat: true, lng: true, phone: true, status: true, match: true, round: true,
  acceptedHospitalId: true, acceptedUnit: true, acceptedAt: true, doctorName: true, holdUntil: true, arrivedAt: true,
  area: { select: { id: true, nameBn: true, nameEn: true } },
} as const satisfies Prisma.CaseSelect;

type DeskRow = Prisma.HospitalRequestGetPayload<{ include: { case: { select: typeof CASE_FOR_DESK } } }>;

/**
 * Requests as the desk sees them. The family's phone shows only to a
 * hospital that was asked, while its request is open or accepted and the
 * case is still open. Blood stock, blood asks and desk changes for every row
 * come from three queries, not one or more per row.
 */
async function deskItems(prisma: PrismaClient, rows: DeskRow[]) {
  const bleedingHospitals = [...new Set(rows.filter((q) => q.case.bleeding).map((q) => q.hospitalId))];
  const acceptedCases = [...new Set(rows.filter((q) => q.status === "accepted").map((q) => q.case.id))];
  const allCases = [...new Set(rows.map((q) => q.case.id))];
  const [stock, asks, changes] = await Promise.all([
    bleedingHospitals.length
      ? prisma.bloodStock.findMany({ where: { hospitalId: { in: bleedingHospitals } }, select: { hospitalId: true, bloodGroup: true, bags: true } })
      : [],
    acceptedCases.length
      ? prisma.caseEvent.findMany({
          where: { caseId: { in: acceptedCases }, kind: { in: ["blood_requested", "blood_donor_reply"] } },
          orderBy: { at: "desc" },
          select: { caseId: true, at: true, kind: true, data: true },
        })
      : [],
    allCases.length
      ? prisma.caseEvent.findMany({
          where: { caseId: { in: allCases }, kind: { in: ["desk_changed", "family_asked_hospital", ...GROUP_EVENTS, LIVE_EVENT] } },
          orderBy: { at: "desc" },
          select: { caseId: true, at: true, kind: true, data: true },
        })
      : [],
  ]);

  return rows.map((q) => {
    const { phone, bloodGroup, ...c } = q.case;
    const showPhone = (q.status === "waiting" || q.status === "accepted") && ["asking", "accepted", "hold_expired"].includes(c.status);
    let compatibleBags: number | null = null;
    if (c.bleeding) {
      const donors: BloodGroup[] = DONORS[bloodGroup ?? "unknown"];
      compatibleBags = stock.filter((b) => b.hospitalId === q.hospitalId && donors.includes(b.bloodGroup)).reduce((n, b) => n + b.bags, 0);
    }
    // Blood this hospital has asked the family for (newest first).
    // Each with the family's reply (donors coming / none found), if any.
    const replies = asks.filter((e) => e.caseId === c.id && e.kind === "blood_donor_reply").map((e) => ({ at: e.at, ...(e.data as { askAt?: string; answer?: string }) }));
    const bloodRequests =
      q.status === "accepted"
        ? asks
            .filter((e) => e.caseId === c.id && e.kind === "blood_requested")
            .map((e) => ({ at: e.at, ...(e.data as { hospitalId?: string; group?: string; bags?: number }) }))
            .filter((e) => e.hospitalId === q.hospitalId)
            .map(({ at, group, bags }) => {
              const r = replies.find((x) => x.askAt === at.toISOString());
              return { at, group: group ?? null, bags: bags ?? 0, reply: r ? { answer: r.answer === "none" ? ("none" as const) : ("coming" as const), at: r.at } : null };
            })
        : [];
    // The latest change a desk made (any hospital's), without who made it.
    const last = changes.find((e) => e.caseId === c.id && e.kind === "desk_changed");
    const deskChange = last
      ? (({ hospitalId, from, to, reason }) => ({ at: last.at, hospitalId, from, to, reason, here: hospitalId === q.hospitalId }))(
          last.data as { hospitalId?: string; from?: { level: string; type: string }; to?: { level: string; type: string }; reason?: string },
        )
      : null;
    // The family's answer to a hospital's blood-group ask, or the ask still waiting.
    const groupEvents = changes.filter((e) => e.caseId === c.id && GROUP_EVENTS.includes(e.kind)).reverse();
    const lastAsk = [...groupEvents].reverse().find((e) => e.kind === "blood_group_asked");
    const pending = pendingGroupAsk(groupEvents);
    const lastAnswer = [...groupEvents].reverse().find((e) => e.kind === "blood_group_given");
    const bloodGroupAsk = lastAsk
      ? {
          at: lastAsk.at,
          here: (lastAsk.data as { hospitalId?: string }).hospitalId === q.hospitalId,
          answered: !pending,
          answer: !pending && lastAnswer ? ((lastAnswer.data as { group?: string }).group ?? null) : null,
          answeredAt: !pending && lastAnswer ? lastAnswer.at : null,
        }
      : null;
    // A nurse has looked at it and set the level: no more "Check".
    const check = deskChange ? [] : checkReasons({ type: c.type, freeText: c.freeText, danger: c.danger as Record<string, unknown>, ai: c.ai as AiReading | null });
    const d = assessDanger(c.type, c.danger as Record<string, boolean>, c.freeText ?? undefined);
    return {
      ...q,
      bloodRequests,
      case: {
        ...c,
        bloodGroup: bloodGroup ? BLOOD_LABEL[bloodGroup] : null,
        phone: showPhone ? phone : null,
        compatibleBags,
        compatibleLabel: compatibleBags === null ? null : stockLabel(compatibleBags),
        acceptedHere: c.acceptedHospitalId === q.hospitalId,
        check,
        deskChange,
        // Help said "This may not be an emergency" and the family chose a hospital anyway.
        bloodGroupAsk,
        // The phone's moving point: only for the hospital that took the patient, while it is on the way.
        live:
          q.status === "accepted" && c.acceptedHospitalId === q.hospitalId && c.status === "accepted"
            ? livePoint(changes.filter((e) => e.caseId === c.id && e.kind === LIVE_EVENT))
            : null,
        askedForHospital: changes.some((e) => e.caseId === c.id && e.kind === "family_asked_hospital"),
        // The danger words in the family's message, and whether they said "No" to the right-now question.
        dangerWords: d.dangerWords.map((w) => w.words),
        wordsDenied: d.wordsDenied,
        // What the patient needs from a hospital, for the desk's "Needs" line.
        needs: caseNeeds({ type: c.type, bleeding: c.bleeding, bloodGroup, needsVentilator: d.needsVentilator, needsAtropine: d.needsAtropine }),
      },
    };
  });
}

/**
 * Obhoy Triage (hospital desk) and the read side for Radar.
 * Every route sits behind requireAuth; the hospital check is assertHospitalAccess.
 */
export function triageRoutes(prisma: PrismaClient, service: CaseService, roads: RoadRouter = new RoadRouter()): Router {
  const r = Router();

  /** Who is signed in, and the hospital whose desk this is (null for ADMIN). */
  r.get("/me", async (_req, res) => {
    const user = authOf(res);
    const u = await prisma.user.findUniqueOrThrow({
      where: { id: user.userId },
      select: { displayName: true, role: true, hospital: { select: { id: true, nameBn: true, nameEn: true, kind: true, lat: true, lng: true } } },
    });
    res.json({ displayName: u.displayName, role: u.role, hospital: u.hospital });
  });

  /**
   * The desk's own hospital at a glance: beds, doctors on duty, equipment,
   * blood and antivenom, prices families see, and today's accepted cases with
   * the average time to answer. Read-only; "today" is the Dhaka day.
   */
  r.get("/desk", requireRole("HOSPITAL_STAFF"), async (_req, res) => {
    const hospitalId = authOf(res).hospitalId!;
    const DHAKA_MS = 6 * 3600_000;
    const day = new Date(Date.now() + DHAKA_MS);
    day.setUTCHours(0, 0, 0, 0);
    const dayStart = new Date(day.getTime() - DHAKA_MS);
    const [h, accepted] = await Promise.all([
      prisma.hospital.findUnique({
        where: { id: hospitalId },
        select: {
          id: true, nameBn: true, nameEn: true, kind: true, phone: true, lat: true, lng: true, pricesPublished: true, districtId: true,
          units: { select: { unit: true, totalBeds: true, freeBeds: true, updatedAt: true }, orderBy: { unit: "asc" } },
          specialists: { select: { specialty: true, onDuty: true, updatedAt: true }, orderBy: { specialty: "asc" } },
          equipment: { select: { equipment: true, working: true, updatedAt: true }, orderBy: { equipment: "asc" } },
          bloodStock: { select: { bloodGroup: true, bags: true, updatedAt: true } },
          antivenom: { select: { vials: true, updatedAt: true } },
          prices: { select: { emergencyType: true, depositBdt: true, minBdt: true, maxBdt: true, updatedAt: true }, orderBy: { emergencyType: "asc" } },
        },
      }),
      prisma.hospitalRequest.findMany({
        where: { hospitalId, status: "accepted", answeredAt: { gte: dayStart } },
        select: { sentAt: true, answeredAt: true },
      }),
    ]);
    if (!h) throw new HttpError(404, "No such hospital");
    // Mass casualty alerts a planner raised on Radar for this hospital's district.
    const alerts = await prisma.massCasualty.findMany({
      where: { districtId: h.districtId, endedAt: null },
      orderBy: { createdAt: "desc" },
      select: { id: true, note: true, createdAt: true, district: { select: { nameBn: true, nameEn: true } } },
    });
    const waits = accepted.map((q) => (q.answeredAt!.getTime() - q.sentAt.getTime()) / 1000).filter((s) => s >= 0);
    // Named doctors (fictional in the demo); none until the doctors migration has run.
    let doctorsReady = true;
    const doctors = await prisma.doctor
      .findMany({ where: { hospitalId }, orderBy: [{ onDuty: "desc" }, { specialty: "asc" }, { name: "asc" }], select: { id: true, name: true, specialty: true, onDuty: true, updatedAt: true } })
      .catch((err) => {
        if (!isMissingTable(err)) throw err;
        doctorsReady = false;
        return [];
      });
    const { bloodStock, antivenom, ...rest } = h;
    res.json({
      ...rest,
      blood: bloodStock.map((b) => ({ group: BLOOD_LABEL[b.bloodGroup], bags: b.bags, label: stockLabel(b.bags), updatedAt: b.updatedAt })),
      antivenomVials: antivenom?.vials ?? 0,
      antivenomUpdatedAt: antivenom?.updatedAt ?? null,
      alerts: alerts.map(({ district, ...a }) => ({ ...a, nameBn: district.nameBn, nameEn: district.nameEn })),
      doctors,
      doctorsReady,
      acceptedToday: accepted.length,
      avgAnswerSeconds: waits.length ? Math.round(waits.reduce((a, b) => a + b, 0) / waits.length) : null,
      dayStart,
    });
  });

  /**
   * Requests carry the case and the family's details, so only the hospital's own
   * desk reads them. Planners (ADMIN) see counts on Radar, never single cases.
   */
  r.get("/requests", requireRole("HOSPITAL_STAFF"), async (_req, res) => {
    const hospitalId = authOf(res).hospitalId!;
    const rows = await prisma.hospitalRequest.findMany({
      where: { hospitalId },
      orderBy: { sentAt: "desc" },
      take: 100,
      include: { case: { select: CASE_FOR_DESK } },
    });
    res.json({
      // The desk's countdowns run on the server's clock, not the browser's.
      serverTime: new Date(),
      requests: await deskItems(prisma, rows),
      unread: await service.unreadCount(hospitalId),
    });
  });

  r.get("/requests/:id", requireRole("HOSPITAL_STAFF"), async (req, res) => {
    const q = await prisma.hospitalRequest.findUnique({
      where: { id: parseUuid(param(req.params.id)) },
      include: { case: { select: CASE_FOR_DESK } },
    });
    if (!q) throw new HttpError(404, "No such request");
    assertHospitalAccess(authOf(res), q.hospitalId, "read");
    res.json((await deskItems(prisma, [q]))[0]);
  });

  /**
   * The road route from the patient's set place to this hospital (OSRM, at most
   * 4 s, cached per case). route is null when OSRM fails: draw a straight line.
   */
  r.get("/requests/:id/route", requireRole("HOSPITAL_STAFF"), async (req, res) => {
    const q = await prisma.hospitalRequest.findUnique({
      where: { id: parseUuid(param(req.params.id)) },
      select: { hospitalId: true, caseId: true, case: { select: { lat: true, lng: true } }, hospital: { select: { lat: true, lng: true } } },
    });
    if (!q) throw new HttpError(404, "No such request");
    assertHospitalAccess(authOf(res), q.hospitalId, "read");
    const route = await roads.route(`${q.caseId}|${q.hospitalId}`, q.case, q.hospital);
    res.json({ route });
  });

  /** The desk opened the request: it no longer counts on the bell. */
  r.post("/requests/:id/read", requireRole("HOSPITAL_STAFF"), async (req, res) => {
    res.json(await service.markRead(authOf(res), parseUuid(param(req.params.id))));
  });

  /** Take the patient: first accept wins, the bed is held 30 minutes. */
  r.post("/requests/:id/accept", requireRole("HOSPITAL_STAFF"), async (req, res) => {
    res.json(await service.accept(authOf(res), parseUuid(param(req.params.id)), AcceptBody.parse(req.body ?? {})));
  });

  /** Can't take the patient, with a reason. Once nobody in the round is left waiting, the next round goes out. */
  r.post("/requests/:id/redirect", requireRole("HOSPITAL_STAFF"), async (req, res) => {
    const { reason } = RedirectBody.parse(req.body);
    res.json(await service.redirect(authOf(res), parseUuid(param(req.params.id)), reason));
  });

  /**
   * A nurse sets the level (red / amber / green: Critical / Serious / Stable)
   * and type, with a short reason. Saved on the case's timeline; the family,
   * the other desks and Radar update at once.
   */
  r.post("/requests/:id/change", requireRole("HOSPITAL_STAFF"), async (req, res) => {
    const body = ChangeBody.parse(req.body);
    res.json(await service.changeLevel(authOf(res), parseUuid(param(req.params.id)), body));
  });

  /** The patient is here: closes the case. */
  r.post("/requests/:id/arrived", requireRole("HOSPITAL_STAFF"), async (req, res) => {
    res.json(await service.arrived(authOf(res), parseUuid(param(req.params.id))));
  });

  /** Ask the family for the patient's blood group: a hospital asked, or the one that took the patient. */
  r.post("/requests/:id/blood-group", requireRole("HOSPITAL_STAFF"), async (req, res) => {
    res.json(await service.askBloodGroup(authOf(res), parseUuid(param(req.params.id))));
  });

  /** Ask the family for blood donors: only the hospital that took the patient. */
  r.post("/requests/:id/blood", requireRole("HOSPITAL_STAFF"), async (req, res) => {
    const { bags, group } = BloodBody.parse(req.body);
    res.json(await service.requestBlood(authOf(res), parseUuid(param(req.params.id)), { bags, group: group ? BLOOD_IN[group] : undefined }));
  });

  /**
   * The desk sets its free beds per unit (never more than the unit has). Every
   * unit sent counts as updated now, even with the same number: "Confirm beds"
   * keeps a hospital reporting on Radar. Radar is told at once.
   */
  r.put("/hospitals/:hospitalId/beds", requireRole("HOSPITAL_STAFF"), async (req, res) => {
    const hospitalId = param(req.params.hospitalId);
    assertHospitalAccess(authOf(res), hospitalId, "write");
    const { units } = BedsBody.parse(req.body);
    const have = await prisma.hospitalUnit.findMany({ where: { hospitalId }, select: { unit: true, totalBeds: true } });
    for (const u of units) {
      const row = have.find((h) => h.unit === u.unit);
      if (!row) throw new HttpError(400, `This hospital has no ${u.unit} unit`);
      if (u.freeBeds > row.totalBeds) throw new HttpError(400, `More free beds than the ${u.unit} unit has (${row.totalBeds})`);
    }
    await prisma.$transaction(
      units.map((u) => prisma.hospitalUnit.update({ where: { hospitalId_unit: { hospitalId, unit: u.unit } }, data: { freeBeds: u.freeBeds, updatedAt: new Date() } })),
    );
    const h = await prisma.hospital.findUniqueOrThrow({
      where: { id: hospitalId },
      select: { districtId: true, units: { select: { unit: true, totalBeds: true, freeBeds: true, updatedAt: true }, orderBy: { unit: "asc" } } },
    });
    service.notifier.toRadar("beds:changed", { hospitalId, districtId: h.districtId });
    res.json({ units: h.units });
  });

  r.get("/hospitals/:hospitalId/stock", async (req, res) => {
    assertHospitalAccess(authOf(res), param(req.params.hospitalId), "read");
    res.json(await readStock(prisma, param(req.params.hospitalId)));
  });

  r.put("/hospitals/:hospitalId/stock", requireRole("HOSPITAL_STAFF"), async (req, res) => {
    const hospitalId = param(req.params.hospitalId);
    assertHospitalAccess(authOf(res), hospitalId, "write");
    const b = StockBody.parse(req.body);
    await prisma.$transaction([
      ...(b.blood ?? []).map(({ group, bags }) =>
        prisma.bloodStock.upsert({
          where: { hospitalId_bloodGroup: { hospitalId, bloodGroup: BLOOD_IN[group]! } },
          create: { hospitalId, bloodGroup: BLOOD_IN[group]!, bags },
          update: { bags },
        }),
      ),
      ...(b.antivenomVials === undefined
        ? []
        : [
            prisma.antivenomStock.upsert({
              where: { hospitalId },
              create: { hospitalId, vials: b.antivenomVials },
              update: { vials: b.antivenomVials },
            }),
          ]),
    ]);
    res.json(await readStock(prisma, hospitalId));
  });

  return r;
}

async function readStock(prisma: PrismaClient, hospitalId: string) {
  const h = await prisma.hospital.findUnique({
    where: { id: hospitalId },
    select: { id: true, bloodStock: true, antivenom: true },
  });
  if (!h) throw new HttpError(404, "No such hospital");
  return {
    hospitalId: h.id,
    blood: h.bloodStock.map((b) => ({ group: BLOOD_LABEL[b.bloodGroup], bags: b.bags, label: stockLabel(b.bags), updatedAt: b.updatedAt })),
    antivenomVials: h.antivenom?.vials ?? 0,
    antivenomUpdatedAt: h.antivenom?.updatedAt ?? null,
  };
}

function parseUuid(id: string): string {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) throw new HttpError(404, "No such request");
  return id;
}
