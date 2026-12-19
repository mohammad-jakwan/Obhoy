// Obhoy Radar's overview, worked out from the live tables:
//  - ICU beds and "reporting" come from the Hospital table the desks update
//    (real hospitals, plus the fictional demo ones while RADAR_DEMO=1);
//  - need and "couldn't place" come from real Help cases, plus the fictional
//    demo history in district_days while RADAR_DEMO=1;
//  - past weeks' free beds come from the daily snapshots in district_days.
// The demo is read as if it had just been seeded (demoClock), so it never goes
// stale; nothing is written for that.
import type { EmergencyType, PrismaClient } from "../generated/prisma/client.js";
import { haversineKm } from "../lib/geo.js";
import {
  ICU_TYPES,
  NEARBY_KM,
  NO_SHIFT,
  REPORTING_MS,
  coverageBand,
  daysAgo,
  demoClock,
  dhakaDay,
  readUpdatedAt,
  groupSmall,
  rankSupport,
  shortfall,
  shownCount,
  weeklyNeed,
  type DemoClock,
  type DistrictFigures,
} from "../lib/radar.js";

const UNPLACED = ["no_answer", "no_hospital"] as const;
const WEEKS = 4;
/** Days of history read: the 28-day window, 4 weeks back. */
const HISTORY_DAYS = 28 + 7 * WEEKS;

type Counts = Partial<Record<EmergencyType, number>>;

interface Live {
  hospitals: number;
  reporting: number;
  icuBeds: number;
  icuFree: number;
  lastUpdate: Date | null;
}

interface DayRow {
  icuFree: number;
  icuNeed: number;
  reporting: number;
  unplaced: Counts;
}

const sum = (c: Counts) => Object.values(c).reduce((n, v) => n + (v ?? 0), 0);
const icuPart = (c: Counts) => ICU_TYPES.reduce((n, t) => n + (c[t] ?? 0), 0);
function add(into: Counts, from: Counts) {
  for (const [t, n] of Object.entries(from) as [EmergencyType, number][]) into[t] = (into[t] ?? 0) + n;
}

/**
 * How far to move the demo's times so it reads as just seeded (see demoClock).
 * No shift when the demo is off or was never seeded.
 */
export async function readDemoClock(prisma: PrismaClient, demo: boolean, now: Date): Promise<DemoClock> {
  if (!demo) return NO_SHIFT;
  const { _max } = await prisma.hospital.aggregate({ where: { demo: true }, _max: { createdAt: true } });
  return demoClock(_max.createdAt, now);
}

/** ICU beds, free ICU beds and reporting per district, from the hospitals in scope. */
async function liveBeds(prisma: PrismaClient, demo: boolean, now: Date, clock: DemoClock = NO_SHIFT) {
  const hospitals = await prisma.hospital.findMany({
    where: demo ? {} : { demo: false },
    select: { districtId: true, demo: true, units: { select: { unit: true, totalBeds: true, freeBeds: true, updatedAt: true } } },
  });
  const by = new Map<string, { real: Live; demo: Live }>();
  const blank = (): Live => ({ hospitals: 0, reporting: 0, icuBeds: 0, icuFree: 0, lastUpdate: null });
  for (const h of hospitals) {
    const row = by.get(h.districtId) ?? { real: blank(), demo: blank() };
    by.set(h.districtId, row);
    const l = h.demo ? row.demo : row.real;
    const last = h.units.reduce<Date | null>((m, u) => {
      const t = readUpdatedAt(u.updatedAt, h.demo, clock);
      return !m || t > m ? t : m;
    }, null);
    l.hospitals += 1;
    if (last && now.getTime() - last.getTime() <= REPORTING_MS) l.reporting += 1;
    if (last && (!l.lastUpdate || last > l.lastUpdate)) l.lastUpdate = last;
    for (const u of h.units) {
      if (u.unit !== "icu") continue;
      l.icuBeds += u.totalBeds;
      l.icuFree += u.freeBeds;
    }
  }
  return by;
}

function both(x: { real: Live; demo: Live } | undefined): Live {
  if (!x) return { hospitals: 0, reporting: 0, icuBeds: 0, icuFree: 0, lastUpdate: null };
  const { real: a, demo: b } = x;
  const last = !a.lastUpdate ? b.lastUpdate : !b.lastUpdate ? a.lastUpdate : a.lastUpdate > b.lastUpdate ? a.lastUpdate : b.lastUpdate;
  return { hospitals: a.hospitals + b.hospitals, reporting: a.reporting + b.reporting, icuBeds: a.icuBeds + b.icuBeds, icuFree: a.icuFree + b.icuFree, lastUpdate: last };
}

/**
 * Calm cases Help pointed to the 16263 helpline or a clinic instead of a
 * hospital, last 7 days and the 7 before: load taken off hospitals. Real
 * families only, national totals only. `available` is false until the
 * calm_advice migration has run.
 */
export async function calmCounts(prisma: PrismaClient, now: Date) {
  const day = 86_400_000;
  try {
    const rows = await prisma.calmAdvice.groupBy({
      by: ["choice"],
      where: { createdAt: { gte: new Date(now.getTime() - 7 * day), lte: now } },
      _count: { _all: true },
    });
    const prev = await prisma.calmAdvice.count({ where: { createdAt: { gte: new Date(now.getTime() - 14 * day), lt: new Date(now.getTime() - 7 * day) } } });
    const of = (c: "helpline" | "clinic") => rows.find((r) => r.choice === c)?._count._all ?? 0;
    return { available: true, total7: of("helpline") + of("clinic"), helpline7: of("helpline"), clinic7: of("clinic"), totalPrev7: prev };
  } catch (err) {
    if ((err as { code?: string }).code === "P2021") return { available: false, total7: 0, helpline7: 0, clinic7: 0, totalPrev7: 0 };
    throw err;
  }
}

export async function buildOverview(prisma: PrismaClient, opts: { demo: boolean; now?: Date }) {
  const now = opts.now ?? new Date();
  const today = dhakaDay(now);
  const since = new Date(today.getTime() - (HISTORY_DAYS + 1) * 86_400_000);
  const clock = await readDemoClock(prisma, opts.demo, now);
  // Demo history is dated from its seed day; read it that many days later.
  const demoSince = new Date(since.getTime() - clock.shiftDays * 86_400_000);

  const [divisions, districts, live, cases, days, alerts] = await Promise.all([
    prisma.division.findMany({ orderBy: { sort: "asc" } }),
    prisma.district.findMany({ select: { id: true, nameBn: true, nameEn: true, lat: true, lng: true, divisionId: true }, orderBy: { nameEn: "asc" } }),
    liveBeds(prisma, opts.demo, now, clock),
    prisma.case.findMany({
      where: { createdAt: { gte: since }, districtId: { not: null } },
      select: { districtId: true, type: true, status: true, createdAt: true },
    }),
    prisma.districtDay.findMany({
      where: opts.demo ? { OR: [{ demo: false, day: { gte: since } }, { demo: true, day: { gte: demoSince } }] } : { demo: false, day: { gte: since } },
      select: { districtId: true, day: true, demo: true, icuFree: true, icuNeed: true, reporting: true, unplaced: true },
    }),
    prisma.massCasualty.findMany({ where: { endedAt: null }, orderBy: { createdAt: "desc" }, select: { id: true, districtId: true, note: true, createdAt: true } }),
  ]);

  // Real cases per district and day: ICU-type emergencies, and the ones no hospital took.
  const caseDays = new Map<string, Map<number, { icu: number; unplaced: Counts }>>();
  for (const c of cases) {
    const ago = daysAgo(c.createdAt, today);
    const m = caseDays.get(c.districtId!) ?? new Map();
    caseDays.set(c.districtId!, m);
    const d = m.get(ago) ?? { icu: 0, unplaced: {} };
    m.set(ago, d);
    if (ICU_TYPES.includes(c.type)) d.icu += 1;
    if ((UNPLACED as readonly string[]).includes(c.status)) d.unplaced[c.type] = (d.unplaced[c.type] ?? 0) + 1;
  }

  // Snapshot rows per district and day, real and demo kept apart.
  const dayRows = new Map<string, Map<number, { real?: DayRow; demo?: DayRow }>>();
  for (const r of days) {
    const ago = daysAgo(r.day, today) - (r.demo ? clock.shiftDays : 0);
    const m = dayRows.get(r.districtId) ?? new Map();
    dayRows.set(r.districtId, m);
    const slot = m.get(ago) ?? {};
    m.set(ago, slot);
    slot[r.demo ? "demo" : "real"] = { icuFree: r.icuFree, icuNeed: r.icuNeed, reporting: r.reporting, unplaced: (r.unplaced ?? {}) as Counts };
  }

  /** ICU-type emergencies in the 28 days ending `weeksBack` weeks ago. */
  const need28 = (id: string, weeksBack: number) => {
    let n = 0;
    for (let ago = 7 * weeksBack; ago < 7 * weeksBack + 28; ago++) {
      n += caseDays.get(id)?.get(ago)?.icu ?? 0;
      n += dayRows.get(id)?.get(ago)?.demo?.icuNeed ?? 0;
    }
    return n;
  };
  /** Free ICU beds as they were `weeksBack` weeks ago (today: the live count). */
  const freeAt = (id: string, weeksBack: number) => {
    const l = live.get(id);
    if (weeksBack === 0) return both(l).icuFree;
    const row = dayRows.get(id)?.get(7 * weeksBack);
    // No snapshot that day (history starts when Radar did): use today's count.
    return (row?.real?.icuFree ?? l?.real.icuFree ?? 0) + (opts.demo ? (row?.demo?.icuFree ?? l?.demo.icuFree ?? 0) : 0);
  };
  const reportingAt = (id: string, weeksBack: number) => {
    const l = live.get(id);
    if (weeksBack === 0) return both(l).reporting;
    const row = dayRows.get(id)?.get(7 * weeksBack);
    return (row?.real?.reporting ?? l?.real.reporting ?? 0) + (opts.demo ? (row?.demo?.reporting ?? l?.demo.reporting ?? 0) : 0);
  };
  const unplacedIn = (id: string, from: number, to: number) => {
    const out: Counts = {};
    for (let ago = from; ago < to; ago++) {
      add(out, caseDays.get(id)?.get(ago)?.unplaced ?? {});
      add(out, dayRows.get(id)?.get(ago)?.demo?.unplaced ?? {});
    }
    return out;
  };

  const rows = districts.map((d) => {
    const l = both(live.get(d.id));
    const weeks = Array.from({ length: WEEKS + 1 }, (_, k) => {
      const need = weeklyNeed(need28(d.id, k));
      const noData = reportingAt(d.id, k) === 0;
      return { need, noData, short: noData ? 0 : shortfall(need, freeAt(d.id, k)) };
    });
    const unplaced7 = unplacedIn(d.id, 0, 7);
    return {
      ...d,
      hospitals: l.hospitals,
      reporting: l.reporting,
      icuBeds: l.icuBeds,
      icuFree: l.icuFree,
      need: weeks[0]!.need,
      short: weeks[0]!.short,
      shortLastWeek: weeks[1]!.noData ? null : weeks[1]!.short,
      occupancy: l.icuBeds > 0 ? (l.icuBeds - l.icuFree) / l.icuBeds : null,
      noData: weeks[0]!.noData,
      lastUpdate: l.lastUpdate,
      weeks,
      unplaced7,
      unplacedPrev7: unplacedIn(d.id, 7, 14),
      unplacedIcu7: icuPart(unplaced7),
    };
  });

  const national = {
    short: rows.reduce((n, r) => n + r.short, 0),
    shortLastWeek: rows.reduce((n, r) => n + r.weeks[1]!.short, 0),
    trend: Array.from({ length: WEEKS + 1 }, (_, i) => {
      const k = WEEKS - i;
      return { weeksAgo: k, short: rows.reduce((n, r) => n + r.weeks[k]!.short, 0) };
    }),
  };

  const hospitals = rows.reduce((n, r) => n + r.hospitals, 0);
  const reporting = rows.reduce((n, r) => n + r.reporting, 0);
  const updatedAt = rows.reduce<Date | null>((m, r) => (r.lastUpdate && (!m || r.lastUpdate > m) ? r.lastUpdate : m), null);

  // Couldn't place: by type nationally and per division; by district only from PRIVACY_MIN up.
  const byType: Counts = {};
  const divisionsOut = divisions.map((v) => {
    const mine = rows.filter((r) => r.divisionId === v.id);
    const types: Counts = {};
    for (const r of mine) add(types, r.unplaced7);
    add(byType, types);
    const { shown, others } = groupSmall(mine.map((r) => ({ districtId: r.id, count: sum(r.unplaced7) })));
    return {
      id: v.id,
      nameBn: v.nameBn,
      nameEn: v.nameEn,
      short: mine.reduce((n, r) => n + r.short, 0),
      unplaced: { total: sum(types), byType: types, districts: shown, others },
    };
  });

  const support = rankSupport(rows.map<DistrictFigures>((r) => r));

  return {
    demo: opts.demo,
    now,
    national,
    coverage: { hospitals, reporting, band: coverageBand(reporting, hospitals), updatedAt },
    unplaced: {
      total7: rows.reduce((n, r) => n + sum(r.unplaced7), 0),
      totalPrev7: rows.reduce((n, r) => n + sum(r.unplacedPrev7), 0),
      byType,
    },
    calm: await calmCounts(prisma, now),
    divisions: divisionsOut,
    districts: rows.map((r) => ({
      id: r.id,
      nameBn: r.nameBn,
      nameEn: r.nameEn,
      divisionId: r.divisionId,
      lat: r.lat,
      lng: r.lng,
      hospitals: r.hospitals,
      reporting: r.reporting,
      icuBeds: r.icuBeds,
      icuFree: r.icuFree,
      need: r.need,
      short: r.short,
      shortLastWeek: r.shortLastWeek,
      occupancy: r.occupancy,
      noData: r.noData,
      lastUpdate: r.lastUpdate,
      // Only from PRIVACY_MIN up; smaller counts stay inside "others".
      unplaced7: shownCount(sum(r.unplaced7)),
      unplacedIcu7: shownCount(sum(r.unplaced7)) == null ? null : r.unplacedIcu7,
    })),
    support,
    massCasualty: await Promise.all(alerts.map(async (a) => ({ ...a, nearby: await nearbyIcu(prisma, opts.demo, a.districtId, clock) }))),
  };
}

/** Free ICU beds in a district and in districts whose centre is within NEARBY_KM. */
export async function nearbyIcu(prisma: PrismaClient, demo: boolean, districtId: string, clock: DemoClock = NO_SHIFT) {
  const [districts, live] = await Promise.all([
    prisma.district.findMany({ select: { id: true, nameBn: true, nameEn: true, lat: true, lng: true } }),
    liveBeds(prisma, demo, new Date(), clock),
  ]);
  const home = districts.find((d) => d.id === districtId);
  if (!home) return [];
  return districts
    .map((d) => ({ districtId: d.id, nameBn: d.nameBn, nameEn: d.nameEn, km: Math.round(haversineKm(home.lat, home.lng, d.lat, d.lng)), icuFree: both(live.get(d.id)).icuFree }))
    .filter((d) => d.km <= NEARBY_KM)
    .sort((a, b) => a.km - b.km);
}

/**
 * Today's real snapshot for every district (demo rows are never touched):
 * ICU beds, free ICU beds and reporting from real hospitals, and today's real
 * ICU-type emergencies and unplaced ones. Run through the day; the last run of
 * a day is what later trends read for it.
 */
export async function snapshotToday(prisma: PrismaClient, now = new Date()) {
  const today = dhakaDay(now);
  const dayStart = new Date(today.getTime() - 6 * 3600_000);
  const [districts, live, cases] = await Promise.all([
    prisma.district.findMany({ select: { id: true } }),
    liveBeds(prisma, false, now),
    prisma.case.findMany({ where: { createdAt: { gte: dayStart }, districtId: { not: null } }, select: { districtId: true, type: true, status: true } }),
  ]);
  const rows = districts.map(({ id }) => {
    const l = live.get(id)?.real;
    const mine = cases.filter((c) => c.districtId === id);
    const unplaced: Counts = {};
    for (const c of mine) if ((UNPLACED as readonly string[]).includes(c.status)) unplaced[c.type] = (unplaced[c.type] ?? 0) + 1;
    return {
      districtId: id,
      day: today,
      demo: false,
      icuBeds: l?.icuBeds ?? 0,
      icuFree: l?.icuFree ?? 0,
      icuNeed: mine.filter((c) => ICU_TYPES.includes(c.type)).length,
      hospitals: l?.hospitals ?? 0,
      reporting: l?.reporting ?? 0,
      unplaced,
    };
  });
  await prisma.$transaction(
    rows.map((r) =>
      prisma.districtDay.upsert({
        where: { districtId_day_demo: { districtId: r.districtId, day: r.day, demo: false } },
        create: r,
        update: { icuBeds: r.icuBeds, icuFree: r.icuFree, icuNeed: r.icuNeed, hospitals: r.hospitals, reporting: r.reporting, unplaced: r.unplaced },
      }),
    ),
  );
  return rows.length;
}
