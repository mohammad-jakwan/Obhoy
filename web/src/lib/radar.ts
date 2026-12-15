// Obhoy Radar's numbers: totals, district shortfalls and the emergencies
// no hospital could take, worked out from the confirmed records.
import { EMERGENCY_TYPES, type EmergencyType } from './catalog';
import { medicalCheck } from './medical';
import type { DistrictForecast, RadarEmergency, RadarRaw } from './types';

export const CRITICAL_UNITS = new Set(['icu', 'hdu', 'ccu', 'picu', 'nicu']);

export interface DistrictSummary {
  id: string;
  name_bn: string;
  name_en: string;
  lat: number;
  lng: number;
  hospitals: number;
  emergencies: number;
  unplaced: number;
  freeBeds: number;
  freeCritical: number;
  canTreat: Record<EmergencyType, boolean>;
  shortfalls: { kind: 'noHospital' | 'type' | 'unplaced' | 'noIcu'; types?: EmergencyType[]; n?: number }[];
}

export interface RadarSummary {
  totals: { emergencies: number; placed: number; unplaced: number; red: number; medianAccept: number | null };
  now: { freeBeds: number; totalBeds: number; freeCritical: number; ambulancesFree: number; ambulancesTotal: number };
  districts: DistrictSummary[];
  unplaced: RadarEmergency[];
}

function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export function isUnplaced(e: { status: string }): boolean {
  return e.status === 'no_answer' || e.status === 'no_hospital';
}

export function summarise(raw: RadarRaw): RadarSummary {
  const em = raw.emergencies;
  const unplaced = em.filter(isUnplaced);
  const totals = {
    emergencies: em.length,
    placed: em.filter((e) => e.accepted_hospital_id).length,
    unplaced: unplaced.length,
    red: em.filter((e) => e.red).length,
    medianAccept: median(em.map((e) => e.minutes_to_accept).filter((x): x is number => typeof x === 'number' && x >= 0)),
  };
  const allUnits = raw.hospitals.flatMap((h) => h.units);
  const now = {
    freeBeds: allUnits.reduce((n, u) => n + u.free_beds, 0),
    totalBeds: allUnits.reduce((n, u) => n + u.total_beds, 0),
    freeCritical: allUnits.filter((u) => CRITICAL_UNITS.has(u.unit)).reduce((n, u) => n + u.free_beds, 0),
    ambulancesFree: raw.ambulances.filter((a) => a.free).length,
    ambulancesTotal: raw.ambulances.length,
  };
  const districts: DistrictSummary[] = raw.districts.map((d) => {
    const hs = raw.hospitals.filter((h) => h.district_id === d.id);
    const units = hs.flatMap((h) => h.units);
    const canTreat = Object.fromEntries(
      EMERGENCY_TYPES.map((t) => [t, hs.some((h) => medicalCheck(h, t, { bleeding: false, group: null }).pass)]),
    ) as Record<EmergencyType, boolean>;
    const dEm = em.filter((e) => e.district_id === d.id);
    const dUnplaced = dEm.filter(isUnplaced).length;
    const freeCritical = units.filter((u) => CRITICAL_UNITS.has(u.unit)).reduce((n, u) => n + u.free_beds, 0);
    const shortfalls: DistrictSummary['shortfalls'] = [];
    if (!hs.length) shortfalls.push({ kind: 'noHospital' });
    else {
      const cant = EMERGENCY_TYPES.filter((t) => !canTreat[t]);
      if (cant.length) shortfalls.push({ kind: 'type', types: cant });
      if (freeCritical === 0) shortfalls.push({ kind: 'noIcu' });
    }
    if (dUnplaced) shortfalls.push({ kind: 'unplaced', n: dUnplaced });
    return {
      id: d.id,
      name_bn: d.name_bn,
      name_en: d.name_en,
      lat: d.lat,
      lng: d.lng,
      hospitals: hs.length,
      emergencies: dEm.length,
      unplaced: dUnplaced,
      freeBeds: units.reduce((n, u) => n + u.free_beds, 0),
      freeCritical,
      canTreat,
      shortfalls,
    };
  });
  return { totals, now, districts, unplaced };
}

export interface RadarPayload {
  raw: RadarRaw;
  summary: RadarSummary;
  forecast: DistrictForecast;
}
