// Suitability Score and Obhoy's own bed-chance estimate.
import type { Unit } from './catalog';

/**
 * S = 0.5 × (1 − t / t_max) + 0.3 × p_free + 0.2 × (1 − ER load).
 * t is travel time, t_max the slowest hospital within 40 km (at least 10 min).
 * Cost is never part of it.
 */
export function suitability(o: { t: number; tMax: number; pFree: number; erLoad: number }): number {
  const tMax = Math.max(10, o.tMax);
  const time = 1 - Math.min(1, Math.max(0, o.t / tMax));
  const p = Math.min(1, Math.max(0, o.pFree));
  const load = Math.min(1, Math.max(0, o.erLoad));
  return 0.5 * time + 0.3 * p + 0.2 * (1 - load);
}

/** New patients per bed per hour that compete for a free bed, by unit. */
export const ADMISSIONS_PER_BED_HOUR: Record<Unit, number> = {
  emergency: 0.3,
  maternity: 0.1,
  dengue: 0.1,
  icu: 0.06,
  hdu: 0.06,
  ccu: 0.06,
  picu: 0.06,
  nicu: 0.06,
  burn: 0.04,
};

/** Assumed age of a bed count when the hospital hasn't said when it updated. */
export const UNKNOWN_UPDATE_MINUTES = 60;

function poissonBelow(k: number, mu: number): number {
  // P(N < k) for N ~ Poisson(mu)
  let term = Math.exp(-mu);
  let sum = 0;
  for (let i = 0; i < k; i++) {
    sum += term;
    term *= mu / (i + 1);
  }
  return sum;
}

/**
 * Obhoy's own estimate of the chance a bed is still free when the patient
 * arrives (used when the AI forecast isn't answering). Other patients arrive
 * at a steady rate for the unit; the bed is still free if fewer than
 * free_beds of them arrive between the last bed update and our arrival.
 */
export function estimatePFree(o: {
  unit: Unit;
  free_beds: number;
  total_beds: number;
  minutes_since_update: number | null;
  eta_min: number;
}): number {
  if (o.free_beds <= 0 || o.total_beds <= 0) return 0;
  const minutes = Math.max(0, o.minutes_since_update ?? UNKNOWN_UPDATE_MINUTES) + Math.max(0, o.eta_min);
  const mu = ADMISSIONS_PER_BED_HOUR[o.unit] * o.total_beds * (minutes / 60);
  return Math.min(1, Math.max(0, poissonBelow(o.free_beds, mu)));
}
