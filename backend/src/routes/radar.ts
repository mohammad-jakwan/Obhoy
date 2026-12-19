import { Router } from "express";
import { z } from "zod";
import type { PrismaClient } from "../generated/prisma/client.js";
import { HttpError } from "../http.js";
import type { Notifier } from "../notify.js";
import { authOf } from "../auth/middleware.js";
import { REPORTING_MS, groupSmall, readUpdatedAt, shownCount, type DemoClock } from "../lib/radar.js";
import { buildOverview, nearbyIcu, readDemoClock } from "../radar/overview.js";

type UnitRow = { unit: string; totalBeds: number; freeBeds: number; updatedAt: Date };

/** One hospital's ICU beds and whether it is reporting (demo times read as just seeded). */
function icuOf(units: UnitRow[], demo: boolean, clock: DemoClock, now: number) {
  const icu = units.find((u) => u.unit === "icu");
  const last = units.reduce<Date | null>((m, u) => {
    const t = readUpdatedAt(u.updatedAt, demo, clock);
    return !m || t > m ? t : m;
  }, null);
  return { icuBeds: icu?.totalBeds ?? 0, icuFree: icu?.freeBeds ?? 0, updatedAt: last, reporting: !!last && now - last.getTime() <= REPORTING_MS };
}

const MassBody = z.object({
  districtId: z.string().min(1).max(40),
  note: z.string().trim().min(1).max(200),
});

/**
 * Obhoy Radar, for health planners (the ADMIN role; enforced where this router
 * is mounted). Reads everything; the one thing it writes is a mass casualty
 * alert, which rings the district's hospital desks.
 * `demo` (RADAR_DEMO=1) adds the fictional demo hospitals and history.
 */
export function radarRoutes(prisma: PrismaClient, notifier: Notifier, opts: { demo: boolean }): Router {
  const r = Router();
  const scope = opts.demo ? {} : { demo: false };

  r.get("/overview", async (_req, res) => {
    res.json(await buildOverview(prisma, { demo: opts.demo }));
  });

  /** Every hospital in scope with its ICU beds and whether it is reporting. */
  r.get("/hospitals", async (_req, res) => {
    const now = Date.now();
    const clock = await readDemoClock(prisma, opts.demo, new Date(now));
    const hospitals = await prisma.hospital.findMany({
      where: scope,
      orderBy: [{ districtId: "asc" }, { nameEn: "asc" }],
      select: {
        id: true, nameBn: true, nameEn: true, kind: true, districtId: true, demo: true, lat: true, lng: true,
        district: { select: { nameBn: true, nameEn: true, divisionId: true } },
        units: { select: { unit: true, totalBeds: true, freeBeds: true, updatedAt: true } },
      },
    });
    res.json({
      hospitals: hospitals.map(({ units, ...h }) => ({ ...h, ...icuOf(units, h.demo, clock, now) })),
    });
  });

  /**
   * Cases open right now (hospitals being asked, or a bed held), added up by
   * district on the server. Privacy as everywhere on Radar: a district is
   * listed only with PRIVACY_MIN or more; smaller ones are summed as "others".
   * Never a case's place, type, phone or code.
   */
  r.get("/live", async (_req, res) => {
    const open = await prisma.case.groupBy({
      by: ["districtId", "level"],
      where: { status: { in: ["asking", "accepted"] }, ...(opts.demo ? {} : { requests: { some: { hospital: { demo: false } } } }) },
      _count: { _all: true },
    });
    const perDistrict = new Map<string, number>();
    const byLevel = { red: 0, amber: 0, green: 0 };
    let total = 0;
    for (const g of open) {
      const n = g._count._all;
      total += n;
      byLevel[g.level] += n;
      const key = g.districtId ?? "";
      perDistrict.set(key, (perDistrict.get(key) ?? 0) + n);
    }
    const { shown, others } = groupSmall([...perDistrict].filter(([id]) => id).map(([districtId, count]) => ({ districtId, count })));
    res.json({
      total,
      byLevel: { red: shownCount(byLevel.red), amber: shownCount(byLevel.amber), green: shownCount(byLevel.green) },
      districts: shown,
      others: others + (perDistrict.get("") ?? 0),
    });
  });

  /** One district's hospitals, fewest free ICU beds first. */
  r.get("/districts/:id/hospitals", async (req, res) => {
    const id = String(req.params.id);
    const d = await prisma.district.findUnique({ where: { id }, select: { id: true, nameBn: true, nameEn: true } });
    if (!d) throw new HttpError(404, "No such district");
    const now = Date.now();
    const clock = await readDemoClock(prisma, opts.demo, new Date(now));
    const hospitals = await prisma.hospital.findMany({
      where: { ...scope, districtId: id },
      select: { id: true, nameBn: true, nameEn: true, demo: true, units: { select: { unit: true, totalBeds: true, freeBeds: true, updatedAt: true } } },
    });
    const rows = hospitals.map(({ units, ...h }) => ({ ...h, ...icuOf(units, h.demo, clock, now) }));
    // Real hospitals first, then those with an ICU, the fullest first.
    rows.sort((a, b) => Number(a.demo) - Number(b.demo) || Number(b.icuBeds > 0) - Number(a.icuBeds > 0) || a.icuFree - b.icuFree || b.icuBeds - a.icuBeds || a.nameEn.localeCompare(b.nameEn));
    res.json({ district: d, hospitals: rows });
  });

  /**
   * Raise a mass casualty alert: marks the district on Radar and rings every
   * real hospital desk in it. Returns the free ICU beds in and near it.
   */
  r.post("/mass-casualty", async (req, res) => {
    const { districtId, note } = MassBody.parse(req.body);
    const d = await prisma.district.findUnique({ where: { id: districtId }, select: { id: true, nameBn: true, nameEn: true } });
    if (!d) throw new HttpError(400, "No such district");
    const alert = await prisma.massCasualty.create({
      data: { districtId, note, createdById: authOf(res).userId },
      select: { id: true, districtId: true, note: true, createdAt: true },
    });
    const desks = await prisma.hospital.findMany({ where: { districtId, demo: false }, select: { id: true } });
    const payload = { ...alert, nameBn: d.nameBn, nameEn: d.nameEn };
    for (const h of desks) notifier.toHospital(h.id, "mass-casualty", payload);
    notifier.toRadar("mass-casualty", payload);
    const clock = await readDemoClock(prisma, opts.demo, new Date());
    res.status(201).json({ alert: payload, desksRung: desks.length, nearby: await nearbyIcu(prisma, opts.demo, districtId, clock) });
  });

  r.post("/mass-casualty/:id/end", async (req, res) => {
    const id = String(req.params.id);
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new HttpError(404, "No such alert");
    const a = await prisma.massCasualty.findUnique({ where: { id } });
    if (!a) throw new HttpError(404, "No such alert");
    if (!a.endedAt) await prisma.massCasualty.update({ where: { id }, data: { endedAt: new Date() } });
    const desks = await prisma.hospital.findMany({ where: { districtId: a.districtId, demo: false }, select: { id: true } });
    for (const h of desks) notifier.toHospital(h.id, "mass-casualty:end", { id });
    notifier.toRadar("mass-casualty:end", { id });
    res.json({ ok: true });
  });

  return r;
}
