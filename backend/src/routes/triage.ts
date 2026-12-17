import { Router } from "express";
import { z } from "zod";
import type { BloodGroup, PrismaClient } from "../generated/prisma/client.js";
import { HttpError, param } from "../http.js";
import { assertHospitalAccess, authOf, requireRole } from "../auth/middleware.js";

const BLOOD_IN: Record<string, BloodGroup> = {
  "A+": "A_POS", "A-": "A_NEG", "B+": "B_POS", "B-": "B_NEG", "AB+": "AB_POS", "AB-": "AB_NEG", "O+": "O_POS", "O-": "O_NEG",
};
const BLOOD_OUT = Object.fromEntries(Object.entries(BLOOD_IN).map(([k, v]) => [v, k])) as Record<BloodGroup, string>;

/** The family's phone is shown only while the case is open. */
const OPEN = new Set(["asking", "accepted"]);

const StockBody = z.object({
  blood: z
    .array(z.object({ group: z.enum(Object.keys(BLOOD_IN) as [string, ...string[]]), bags: z.number().int().min(0).max(10_000) }))
    .max(8)
    .optional(),
  antivenomVials: z.number().int().min(0).max(10_000).optional(),
});

/**
 * Obhoy Triage (hospital desk) and the read side for Radar.
 * Every route sits behind requireAuth; the hospital check is assertHospitalAccess.
 */
export function triageRoutes(prisma: PrismaClient): Router {
  const r = Router();

  /** Staff: their hospital's requests. Admin: everyone's, optionally one hospital. */
  r.get("/requests", async (req, res) => {
    const user = authOf(res);
    const hospitalId =
      user.role === "HOSPITAL_STAFF" ? user.hospitalId! : typeof req.query.hospitalId === "string" ? req.query.hospitalId : undefined;
    const rows = await prisma.hospitalRequest.findMany({
      where: { hospitalId },
      orderBy: { sentAt: "desc" },
      take: 100,
      include: { case: { select: { code: true, type: true, red: true, status: true, createdAt: true } } },
    });
    res.json({ requests: rows, unread: rows.filter((q) => !q.readAt && q.status === "waiting").length });
  });

  r.get("/requests/:id", async (req, res) => {
    const user = authOf(res);
    const q = await prisma.hospitalRequest.findUnique({ where: { id: parseUuid(param(req.params.id)) }, include: { case: true } });
    if (!q) throw new HttpError(404, "No such request");
    assertHospitalAccess(user, q.hospitalId, "read");
    const { phone, ...rest } = q.case;
    res.json({ ...q, case: { ...rest, bloodGroup: rest.bloodGroup ? (BLOOD_OUT[rest.bloodGroup as BloodGroup] ?? "unknown") : null, phone: OPEN.has(rest.status) ? phone : null } });
  });

  /** The desk opened the request: it no longer counts on the bell. */
  r.post("/requests/:id/read", requireRole("HOSPITAL_STAFF"), async (req, res) => {
    const user = authOf(res);
    const q = await prisma.hospitalRequest.findUnique({ where: { id: parseUuid(param(req.params.id)) }, select: { hospitalId: true, readAt: true } });
    if (!q) throw new HttpError(404, "No such request");
    assertHospitalAccess(user, q.hospitalId, "write");
    const updated = await prisma.hospitalRequest.update({ where: { id: param(req.params.id) }, data: { readAt: q.readAt ?? new Date() } });
    res.json({ id: updated.id, readAt: updated.readAt });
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
    blood: h.bloodStock.map((b) => ({ group: BLOOD_OUT[b.bloodGroup], bags: b.bags, updatedAt: b.updatedAt })),
    antivenomVials: h.antivenom?.vials ?? 0,
    antivenomUpdatedAt: h.antivenom?.updatedAt ?? null,
  };
}

function parseUuid(id: string): string {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) throw new HttpError(404, "No such request");
  return id;
}
