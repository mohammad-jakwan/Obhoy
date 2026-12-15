// Dispatch planning: which hospitals to ask, in which order.
import { MAX_KM, MAX_ROUNDS, ROUND_SIZE, type BloodAnswer, type EmergencyType, type Unit } from './catalog';
import { haversineKm, travelMinutes } from './geo';
import { medicalCheck, type CheckResult } from './medical';
import { suitability } from './score';
import type { Hospital, NearestEr, PlanItem, PSource, SkippedItem } from './types';

export interface BedItem {
  hospital_id: string;
  unit: Unit;
  free_beds: number;
  total_beds: number;
  minutes_since_update: number | null;
  eta_min: number;
  hour: number;
}

export interface BedForecast {
  values: number[];
  sources: PSource[];
  model: string;
}

export type BedForecaster = (items: BedItem[]) => Promise<BedForecast>;

export interface PlanResult {
  match: 'full' | 'partial' | 'none';
  plan: PlanItem[];
  skipped: SkippedItem[];
  nearestEr: NearestEr | null;
  tMax: number | null;
  bedModel: string | null;
}

/** Hour of day in Dhaka (UTC+6, no daylight saving). */
export function dhakaHour(now: Date): number {
  return (now.getUTCHours() + 6) % 24;
}

const round2 = (x: number) => Math.round(x * 100) / 100;

/**
 * 1. Hospitals within 40 km, by travel time.
 * 2. Medical check for each.
 * 3. Full match: score the ones that pass (bed chance from the AI forecast or
 *    Obhoy's estimate) and ask the best, 3 at a time, up to 3 rounds. Also
 *    list up to 3 nearer hospitals the check ruled out, with why.
 * 4. No full match: ask the 3 closest anyway, each labelled with what it lacks.
 * 5. Nothing within 40 km: no one to ask (the family is shown 999 and the
 *    nearest emergency room, and Radar logs the case).
 */
export async function buildPlan(o: {
  hospitals: Hospital[];
  lat: number;
  lng: number;
  type: EmergencyType;
  bleeding: boolean;
  bloodGroup: BloodAnswer | null;
  now: Date;
  forecast: BedForecaster;
}): Promise<PlanResult> {
  const all = o.hospitals.map((h) => {
    const km = haversineKm(o.lat, o.lng, h.lat, h.lng);
    return { h, km, t: travelMinutes(km) };
  });

  const ers = all.filter((x) => x.h.units.some((u) => u.unit === 'emergency' && u.total_beds > 0)).sort((a, b) => a.km - b.km);
  const nearestEr: NearestEr | null = ers[0] ? { hospital_id: ers[0].h.id, km: round2(ers[0].km), t_min: round2(ers[0].t) } : null;

  const near = all
    .filter((x) => x.km <= MAX_KM)
    .sort((a, b) => a.t - b.t || a.h.id.localeCompare(b.h.id));
  if (near.length === 0) return { match: 'none', plan: [], skipped: [], nearestEr, tMax: null, bedModel: null };

  const tMax = Math.max(10, ...near.map((x) => x.t));
  const checked = near.map((x) => ({ ...x, check: medicalCheck(x.h, o.type, { bleeding: o.bleeding, group: o.bloodGroup }) }));
  const passing = checked.filter((x) => x.check.pass);
  const hour = dhakaHour(o.now);

  const bedItem = (x: (typeof checked)[number], unit: Unit): BedItem => {
    const row = x.h.units.find((u) => u.unit === unit);
    const updated = row?.updated_at ? Date.parse(row.updated_at) : NaN;
    return {
      hospital_id: x.h.id,
      unit,
      free_beds: row?.free_beds ?? 0,
      total_beds: row?.total_beds ?? 0,
      minutes_since_update: Number.isFinite(updated) ? Math.max(0, (o.now.getTime() - updated) / 60000) : null,
      eta_min: x.t,
      hour,
    };
  };

  const toItem = (x: (typeof checked)[number], check: CheckResult, p: number, src: PSource): PlanItem => ({
    hospital_id: x.h.id,
    unit: check.unit?.unit ?? check.fallbackUnit,
    score: round2(suitability({ t: x.t, tMax, pFree: p, erLoad: x.h.er_load })),
    t_min: round2(x.t),
    km: round2(x.km),
    p_free: round2(p),
    p_source: src,
    missing: check.missing,
  });

  if (passing.length > 0) {
    const fc = await o.forecast(passing.map((x) => bedItem(x, x.check.unit!.unit)));
    const scored = passing
      .map((x, i) => toItem(x, x.check, fc.values[i], fc.sources[i]))
      .sort((a, b) => b.score - a.score || a.t_min - b.t_min || a.hospital_id.localeCompare(b.hospital_id));
    const plan = scored.slice(0, ROUND_SIZE * MAX_ROUNDS);
    const firstT = plan[0].t_min;
    const skipped: SkippedItem[] = checked
      .filter((x) => !x.check.pass && x.t < firstT)
      .slice(0, 3)
      .map((x) => ({ hospital_id: x.h.id, t_min: round2(x.t), km: round2(x.km), missing: x.check.missing }));
    return { match: 'full', plan, skipped, nearestEr, tMax: round2(tMax), bedModel: fc.model };
  }

  // No full match: the 3 closest, each labelled with what it lacks.
  const closest = checked.slice(0, ROUND_SIZE);
  const withUnit = closest.filter((x) => x.check.fallbackUnit);
  const fc = withUnit.length
    ? await o.forecast(withUnit.map((x) => bedItem(x, x.check.fallbackUnit!)))
    : { values: [], sources: [], model: '' };
  const plan = closest.map((x) => {
    const i = withUnit.indexOf(x);
    return toItem(x, x.check, i >= 0 ? fc.values[i] : 0, i >= 0 ? fc.sources[i] : 'estimate');
  });
  return { match: 'partial', plan, skipped: [], nearestEr, tMax: round2(tMax), bedModel: fc.model || null };
}
