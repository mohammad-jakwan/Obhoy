// Obhoy Radar's sums, kept free of the database so they can be tested on their own.
//
//   Short = expected ICU need from the last 28 days, minus ICU beds available.
//
// Expected need is the weekly average of emergencies, over the last 28 days,
// whose type can need an ICU bed. Available is the ICU beds free now.
import type { EmergencyType } from "../generated/prisma/client.js";
import { REQUIREMENTS } from "./catalog.js";
import { haversineKm } from "./geo.js";

/** Emergency types whose care can need an ICU bed (ICU is one of their units). */
export const ICU_TYPES = (Object.keys(REQUIREMENTS) as EmergencyType[]).filter((t) => REQUIREMENTS[t].units.includes("icu"));

/** A hospital is reporting if its beds were updated in the last 24 hours. */
export const REPORTING_MS = 24 * 3600_000;

/** Counts of unplaced emergencies below this are never shown for one district. */
export const PRIVACY_MIN = 5;

/** A district a transfer can go to needs at least this many ICU beds to spare. */
export const TRANSFER_MIN_SPARE = 3;

/** How far "near" a mass casualty reaches, between district centres. */
export const NEARBY_KM = 60;

export type Coverage = "high" | "medium" | "low";

/** High is 80% or more of hospitals reporting, medium 50 to 79%, low under 50%. */
export function coverageBand(reporting: number, hospitals: number): Coverage {
  if (hospitals <= 0) return "low";
  const share = reporting / hospitals;
  return share >= 0.8 ? "high" : share >= 0.5 ? "medium" : "low";
}

/** ICU-type emergencies over 28 days, as a weekly figure. */
export function weeklyNeed(emergencies28Days: number): number {
  return Math.round(emergencies28Days / 4);
}

export function shortfall(need: number, free: number): number {
  return Math.max(0, need - free);
}

/** "Add N beds within 2 weeks" when it is getting worse or the ICU is 90%+ full, else 4 weeks. */
export function timeFrameWeeks(short: number, shortLastWeek: number | null, occupancy: number | null): 2 | 4 {
  return (shortLastWeek != null && short > shortLastWeek) || (occupancy != null && occupancy >= 0.9) ? 2 : 4;
}

export interface DistrictFigures {
  id: string;
  lat: number;
  lng: number;
  need: number;
  icuFree: number;
  occupancy: number | null;
  short: number;
  shortLastWeek: number | null;
  noData: boolean;
}

export interface SupportItem {
  districtId: string;
  add: number;
  weeks: 2 | 4;
  sendTo: { districtId: string; spare: number; km: number } | null;
}

/**
 * Where to add support: districts short of ICU beds, most short first, each
 * with the nearest district that has at least TRANSFER_MIN_SPARE beds beyond
 * its own expected need, for patients until the new beds are there.
 */
export function rankSupport(districts: DistrictFigures[], limit = 5): SupportItem[] {
  const spareOf = (d: DistrictFigures) => (d.noData ? 0 : d.icuFree - d.need);
  const donors = districts.filter((d) => spareOf(d) >= TRANSFER_MIN_SPARE);
  return districts
    .filter((d) => !d.noData && d.short > 0)
    .sort((a, b) => b.short - a.short || (b.occupancy ?? 0) - (a.occupancy ?? 0) || a.id.localeCompare(b.id))
    .slice(0, limit)
    .map((d) => {
      const near = donors
        .filter((o) => o.id !== d.id)
        .map((o) => ({ districtId: o.id, spare: spareOf(o), km: Math.round(haversineKm(d.lat, d.lng, o.lat, o.lng)) }))
        .sort((a, b) => a.km - b.km)[0];
      return { districtId: d.id, add: d.short, weeks: timeFrameWeeks(d.short, d.shortLastWeek, d.occupancy), sendTo: near ?? null };
    });
}

/**
 * Privacy: a district's count is shown only when it is PRIVACY_MIN or more;
 * smaller ones are added together as "others" and never sent on their own.
 */
export function groupSmall<T extends { count: number }>(rows: T[], min = PRIVACY_MIN): { shown: T[]; others: number } {
  const shown = rows.filter((r) => r.count >= min).sort((a, b) => b.count - a.count);
  const others = rows.filter((r) => r.count > 0 && r.count < min).reduce((n, r) => n + r.count, 0);
  return { shown, others };
}

/** A count only if it may be shown on its own, else null. */
export function shownCount(n: number, min = PRIVACY_MIN): number | null {
  return n >= min ? n : null;
}

/** The Dhaka calendar day (UTC midnight of that date, as Postgres `date` reads it). */
export function dhakaDay(at: Date): Date {
  const d = new Date(at.getTime() + 6 * 3600_000);
  d.setUTCHours(0, 0, 0, 0);
  return d;
}

/** Whole Dhaka days between `day` and today: 0 today, 1 yesterday. */
export function daysAgo(day: Date, today: Date): number {
  return Math.round((today.getTime() - dhakaDay(day).getTime()) / 86_400_000);
}

/**
 * The fictional demo is read as if it had just been seeded, so it never goes
 * stale: its hospitals' "beds updated" times move forward by the time since
 * seeding, and its daily history by the whole Dhaka days since. Nothing is
 * written; real hospitals and real history are never shifted.
 */
export interface DemoClock {
  shiftMs: number;
  shiftDays: number;
}

export const NO_SHIFT: DemoClock = { shiftMs: 0, shiftDays: 0 };

/** `seededAt`: when the demo seed ran (its hospitals' creation time), or null without demo data. */
export function demoClock(seededAt: Date | null, now: Date): DemoClock {
  if (!seededAt) return NO_SHIFT;
  return {
    shiftMs: Math.max(0, now.getTime() - seededAt.getTime()),
    shiftDays: Math.max(0, daysAgo(seededAt, dhakaDay(now))),
  };
}

/** A unit's "beds updated" time as Radar reads it: demo times move with the clock. */
export function readUpdatedAt(updatedAt: Date, demo: boolean, clock: DemoClock): Date {
  return demo && clock.shiftMs ? new Date(updatedAt.getTime() + clock.shiftMs) : updatedAt;
}
