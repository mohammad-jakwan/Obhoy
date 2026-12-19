// Which hospitals to ask, in which order. Pure: no database, no clock.
// Ported from v2 (web/src/lib/plan.ts, medical.ts) with snakebite and poisoning.
import type { BloodAnswer, EmergencyType, EquipmentKind, MatchKind, Specialty, Unit } from "../generated/prisma/client.js";
import { BLOOD_LABEL, DONORS, MAX_KM, MAX_ROUNDS, REQUIREMENTS, ROUND_SIZE } from "./catalog.js";
import { haversineKm, travelMinutes } from "./geo.js";
import { estimatePFree, suitability } from "./score.js";

/** The parts of a hospital the plan needs (what loadHospitals() returns). */
export interface HospitalSnapshot {
  id: string;
  lat: number;
  lng: number;
  erLoad: { load: number } | null;
  units: { unit: Unit; totalBeds: number; freeBeds: number; updatedAt: Date }[];
  specialists: { specialty: Specialty; onDuty: boolean }[];
  equipment: { equipment: EquipmentKind; working: boolean }[];
  bloodStock: { bloodGroup: string; bags: number }[];
  antivenom: { vials: number } | null;
}

export type Missing =
  | { kind: "specialist"; item: Specialty }
  | { kind: "equipment"; item: EquipmentKind }
  | { kind: "bed"; item: string }
  | { kind: "blood_bank"; item: "blood_bank" }
  | { kind: "blood"; item: string }
  | { kind: "antivenom"; item: "antivenom" };

export interface CaseNeeds {
  type: EmergencyType;
  bleeding: boolean;
  bloodGroup: BloodAnswer | null;
  needsVentilator: boolean;
  needsAtropine: boolean;
}

export interface CheckResult {
  pass: boolean;
  /** The unit to admit to: the first listed unit with a free bed. */
  unit: HospitalSnapshot["units"][number] | null;
  /** For a hospital that fails: the first listed unit it has at all. */
  fallbackUnit: Unit | null;
  missing: Missing[];
  compatibleBags: number;
}

/**
 * A hospital passes when every listed specialist is on duty, every listed
 * piece of equipment works, and at least one listed unit has a free bed.
 * Bleeding also needs a working blood bank with a compatible bag; snakebite
 * needs antivenom; neurotoxic or pesticide signs add a ventilator (and atropine).
 */
/**
 * What a case needs from a hospital: the type's specialists, equipment and
 * units, plus a ventilator or atropine for neurotoxic or pesticide signs, a
 * blood bank when bleeding, and antivenom for snakebite. The medical check and
 * the Triage desk's "Needs" line both read this.
 */
export function caseNeeds(needs: CaseNeeds) {
  const req = REQUIREMENTS[needs.type];
  const equipment: EquipmentKind[] = [...req.equipment];
  if (needs.needsVentilator) equipment.push("ventilator");
  if (needs.needsAtropine) equipment.push("atropine");
  return {
    specialists: [...req.specialists],
    equipment,
    units: [...req.units],
    antivenom: Boolean(req.antivenom),
    /** The blood group to give ("unknown" counts as O-), when bleeding. */
    blood: needs.bleeding ? BLOOD_LABEL[needs.bloodGroup ?? "unknown"] : null,
  };
}

export function medicalCheck(h: HospitalSnapshot, needs: CaseNeeds): CheckResult {
  const req = REQUIREMENTS[needs.type];
  const missing: Missing[] = [];
  const { equipment } = caseNeeds(needs);

  for (const s of req.specialists) {
    if (!h.specialists.some((x) => x.specialty === s && x.onDuty)) missing.push({ kind: "specialist", item: s });
  }
  for (const e of equipment) {
    if (!h.equipment.some((x) => x.equipment === e && x.working)) missing.push({ kind: "equipment", item: e });
  }
  if (req.antivenom && (h.antivenom?.vials ?? 0) < 1) missing.push({ kind: "antivenom", item: "antivenom" });

  let unit: CheckResult["unit"] = null;
  for (const u of req.units) {
    const row = h.units.find((x) => x.unit === u && x.freeBeds > 0);
    if (row) {
      unit = row;
      break;
    }
  }
  if (!unit) missing.push({ kind: "bed", item: req.units.join(",") });
  const fallbackUnit = unit?.unit ?? req.units.find((u) => h.units.some((x) => x.unit === u && x.totalBeds > 0)) ?? null;

  let compatibleBags = 0;
  if (needs.bleeding) {
    const donors: string[] = DONORS[needs.bloodGroup ?? "unknown"];
    compatibleBags = h.bloodStock.filter((b) => donors.includes(b.bloodGroup)).reduce((n, b) => n + b.bags, 0);
    const bank = h.equipment.some((x) => x.equipment === "blood_bank" && x.working);
    if (!bank) missing.push({ kind: "blood_bank", item: "blood_bank" });
    // The item is the label people read ("AB+"), not the database name ("AB_POS").
    else if (compatibleBags < 1) missing.push({ kind: "blood", item: BLOOD_LABEL[needs.bloodGroup ?? "unknown"] });
  }

  return { pass: missing.length === 0, unit, fallbackUnit, missing, compatibleBags };
}

export interface PlanItem {
  hospitalId: string;
  unit: Unit | null;
  score: number;
  tMin: number;
  km: number;
  pFree: number;
  pSource: "estimate";
  /** The ER load used in the score (0 empty to 1 overflowing). */
  erLoad: number;
  /** Why this hospital is on the list, shown to the family (see rankReasons). */
  reason: RankReason;
  missing: Missing[];
}

/** The plain reason on each row of the family's list. */
export type RankReason = "nearest" | "beds" | "er" | "next_nearest";

/**
 * Why each hospital is where it is, among the ones asked in the same round:
 * the nearest says "Nearest"; each other one names the part of the score
 * where it beats the nearest by most, more free beds (0.3 x p_free) or a
 * quieter ER (0.2 x (1 - load)); one that beats it on neither is "Next nearest".
 * The order itself is always the score's.
 */
export function rankReasons<T extends { tMin: number; pFree: number; erLoad: number }>(items: T[], roundSize = ROUND_SIZE): RankReason[] {
  const out: RankReason[] = [];
  for (let i = 0; i < items.length; i += roundSize) {
    const group = items.slice(i, i + roundSize);
    const nearest = group.reduce((best, x) => (x.tMin < best.tMin ? x : best), group[0]!);
    for (const x of group) {
      if (x === nearest) {
        out.push("nearest");
        continue;
      }
      const beds = 0.3 * (x.pFree - nearest.pFree);
      const er = 0.2 * (nearest.erLoad - x.erLoad);
      out.push(beds <= 0 && er <= 0 ? "next_nearest" : beds >= er ? "beds" : "er");
    }
  }
  return out;
}

export interface PlanResult {
  match: MatchKind;
  /** Ranked; round n asks items [(n-1)*3, n*3). */
  plan: PlanItem[];
  /** Nearer hospitals the check ruled out, with why. */
  skipped: { hospitalId: string; tMin: number; km: number; missing: Missing[] }[];
  nearestEr: { hospitalId: string; km: number; tMin: number } | null;
  tMax: number | null;
}

const round2 = (x: number) => Math.round(x * 100) / 100;

/**
 * 1. Hospitals within 40 km, by travel time.
 * 2. Medical check for each.
 * 3. Full match: score those that pass and ask the best, 3 at a time, up to
 *    3 rounds. Also list up to 3 nearer hospitals that failed, with why.
 * 4. No full match: ask the closest anyway, 3 at a time, up to 3 rounds (9,
 *    closest first), each labelled with what it lacks. Keeping more than 3
 *    means a Forward on a partial case still has someone to ask next.
 * 5. Nothing within 40 km: no one to ask (999 and the nearest ER).
 */
export function buildPlan(hospitals: HospitalSnapshot[], at: { lat: number; lng: number }, needs: CaseNeeds, now: Date): PlanResult {
  const all = hospitals.map((h) => {
    const km = haversineKm(at.lat, at.lng, h.lat, h.lng);
    return { h, km, t: travelMinutes(km) };
  });

  const ers = all.filter((x) => x.h.units.some((u) => u.unit === "emergency" && u.totalBeds > 0)).sort((a, b) => a.km - b.km);
  const nearestEr = ers[0] ? { hospitalId: ers[0].h.id, km: round2(ers[0].km), tMin: round2(ers[0].t) } : null;

  const near = all.filter((x) => x.km <= MAX_KM).sort((a, b) => a.t - b.t || a.h.id.localeCompare(b.h.id));
  if (near.length === 0) return { match: "none", plan: [], skipped: [], nearestEr, tMax: null };

  const tMax = Math.max(10, ...near.map((x) => x.t));
  const checked = near.map((x) => ({ ...x, check: medicalCheck(x.h, needs) }));

  const toItem = (x: (typeof checked)[number], unit: Unit | null): PlanItem => {
    const row = unit ? x.h.units.find((u) => u.unit === unit) : undefined;
    const pFree = row
      ? estimatePFree({
          unit: row.unit,
          freeBeds: row.freeBeds,
          totalBeds: row.totalBeds,
          minutesSinceUpdate: Math.max(0, (now.getTime() - row.updatedAt.getTime()) / 60_000),
          etaMin: x.t,
        })
      : 0;
    const erLoad = x.h.erLoad?.load ?? 0.5;
    return {
      hospitalId: x.h.id,
      unit,
      score: round2(suitability({ t: x.t, tMax, pFree, erLoad })),
      tMin: round2(x.t),
      km: round2(x.km),
      pFree: round2(pFree),
      pSource: "estimate",
      erLoad: round2(erLoad),
      reason: "nearest",
      missing: x.check.missing,
    };
  };

  const passing = checked.filter((x) => x.check.pass);
  if (passing.length > 0) {
    const plan = passing
      .map((x) => toItem(x, x.check.unit!.unit))
      .sort((a, b) => b.score - a.score || a.tMin - b.tMin || a.hospitalId.localeCompare(b.hospitalId))
      .slice(0, ROUND_SIZE * MAX_ROUNDS);
    withReasons(plan);
    const firstT = plan[0]!.tMin;
    const skipped = checked
      .filter((x) => !x.check.pass && x.t < firstT)
      .slice(0, 3)
      .map((x) => ({ hospitalId: x.h.id, tMin: round2(x.t), km: round2(x.km), missing: x.check.missing }));
    return { match: "full", plan, skipped, nearestEr, tMax: round2(tMax) };
  }

  const closest = withReasons(checked.slice(0, ROUND_SIZE * MAX_ROUNDS).map((x) => toItem(x, x.check.fallbackUnit)));
  return { match: "partial", plan: closest, skipped: [], nearestEr, tMax: round2(tMax) };
}

function withReasons(items: PlanItem[]): PlanItem[] {
  rankReasons(items).forEach((r, i) => (items[i]!.reason = r));
  return items;
}
