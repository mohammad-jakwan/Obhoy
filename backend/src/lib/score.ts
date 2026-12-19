// Suitability Score and Obhoy's own estimate of the chance a bed is free.
import type { Unit } from "../generated/prisma/client.js";

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/**
 * S = 0.5 x (1 - t / t_max) + 0.3 x p_free + 0.2 x (1 - ER load).
 * t is travel time, t_max the slowest hospital within 40 km (at least 10 min).
 * Cost is never part of it.
 */
export function suitability(o: { t: number; tMax: number; pFree: number; erLoad: number }): number {
  const tMax = Math.max(10, o.tMax);
  return 0.5 * (1 - clamp01(o.t / tMax)) + 0.3 * clamp01(o.pFree) + 0.2 * (1 - clamp01(o.erLoad));
}

/** New patients per bed per hour that compete for a free bed, by unit. */
export const ADMISSIONS_PER_BED_HOUR: Record<Unit, number> = {
  emergency: 0.3, maternity: 0.1, dengue: 0.1, icu: 0.06, hdu: 0.06, ccu: 0.06, picu: 0.06, nicu: 0.06, burn: 0.04,
};

/** Assumed age of a bed count when the hospital hasn't said when it updated. */
export const UNKNOWN_UPDATE_MINUTES = 60;

/** P(N < k) for N ~ Poisson(mu). */
function poissonBelow(k: number, mu: number): number {
  let term = Math.exp(-mu);
  let sum = 0;
  for (let i = 0; i < k; i++) {
    sum += term;
    term *= mu / (i + 1);
  }
  return sum;
}

/**
 * The chance a bed is still free when the patient arrives. Other patients
 * arrive at a steady rate for the unit; the bed is still free if fewer than
 * freeBeds of them arrive between the last bed update and our arrival.
 */
export function estimatePFree(o: { unit: Unit; freeBeds: number; totalBeds: number; minutesSinceUpdate: number | null; etaMin: number }): number {
  if (o.freeBeds <= 0 || o.totalBeds <= 0) return 0;
  const minutes = Math.max(0, o.minutesSinceUpdate ?? UNKNOWN_UPDATE_MINUTES) + Math.max(0, o.etaMin);
  const mu = ADMISSIONS_PER_BED_HOUR[o.unit] * o.totalBeds * (minutes / 60);
  return clamp01(poissonBelow(o.freeBeds, mu));
}
