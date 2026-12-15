// The medical check: pass or fail, with the list of what a hospital lacks.
import { DONORS, REQUIREMENTS, type BloodAnswer, type EmergencyType, type Unit } from './catalog';
import type { Hospital, Missing, UnitRow } from './types';

export interface CheckResult {
  pass: boolean;
  /** The unit to admit to: the first listed unit with a free bed. */
  unit: UnitRow | null;
  /** For a hospital that fails: the first listed unit it has at all (to show what it lacks). */
  fallbackUnit: Unit | null;
  missing: Missing[];
  compatibleBags: number;
}

/**
 * A hospital passes when every listed specialist is on duty, every listed
 * piece of equipment works, and at least one listed unit has a free bed
 * (first is preferred). When the patient is bleeding it also needs a
 * working blood bank with at least one bag the patient can receive.
 */
export function medicalCheck(h: Hospital, type: EmergencyType, blood: { bleeding: boolean; group: BloodAnswer | null }): CheckResult {
  const req = REQUIREMENTS[type];
  const missing: Missing[] = [];

  for (const s of req.specialists) {
    if (!h.staff.some((x) => x.specialty === s && x.on_duty)) missing.push({ kind: 'specialist', item: s });
  }
  for (const e of req.equipment) {
    if (!h.equipment.some((x) => x.equipment === e && x.working)) missing.push({ kind: 'equipment', item: e });
  }

  let unit: UnitRow | null = null;
  for (const u of req.units) {
    const row = h.units.find((x) => x.unit === u && x.free_beds > 0);
    if (row) {
      unit = row;
      break;
    }
  }
  if (!unit) missing.push({ kind: 'bed', item: req.units.join(',') });
  const fallbackUnit = unit?.unit ?? req.units.find((u) => h.units.some((x) => x.unit === u && x.total_beds > 0)) ?? null;

  let compatibleBags = 0;
  if (blood.bleeding) {
    const donors = DONORS[blood.group ?? 'unknown'];
    compatibleBags = h.blood.filter((b) => donors.includes(b.blood_group)).reduce((n, b) => n + b.bags, 0);
    const bank = h.equipment.some((x) => x.equipment === 'blood_bank' && x.working);
    if (!bank) missing.push({ kind: 'blood_bank', item: 'blood_bank' });
    else if (compatibleBags < 1) missing.push({ kind: 'blood', item: blood.group ?? 'unknown' });
  }

  return { pass: missing.length === 0, unit, fallbackUnit, missing, compatibleBags };
}
