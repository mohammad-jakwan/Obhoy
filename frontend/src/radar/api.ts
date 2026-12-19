// Obhoy Radar talking to the backend. Planners send their token as
// `Authorization: Bearer <jwt>`; it is kept on this computer for one shift,
// apart from any Triage desk sign-in on the same browser.
import { API_URL } from "@/help/api";
import type { EmergencyType } from "@/help/texts";
import { ApiError, signIn, type Session } from "@/triage/api";

export { ApiError, signIn, type Session };

export type Coverage = "high" | "medium" | "low";
export type Counts = Partial<Record<EmergencyType, number>>;

export interface District {
  id: string;
  nameBn: string;
  nameEn: string;
  divisionId: string | null;
  lat: number;
  lng: number;
  hospitals: number;
  reporting: number;
  icuBeds: number;
  icuFree: number;
  need: number;
  short: number;
  shortLastWeek: number | null;
  occupancy: number | null;
  noData: boolean;
  lastUpdate: string | null;
  /** Null when under 5 (privacy: it stays inside "others"). */
  unplaced7: number | null;
  unplacedIcu7: number | null;
}

export interface Division {
  id: string;
  nameBn: string;
  nameEn: string;
  short: number;
  unplaced: { total: number; byType: Counts; districts: { districtId: string; count: number }[]; others: number };
}

export interface MassAlert {
  id: string;
  districtId: string;
  note: string;
  createdAt: string;
  nearby: Nearby[];
}

export interface Nearby {
  districtId: string;
  nameBn: string;
  nameEn: string;
  km: number;
  icuFree: number;
}

export interface Overview {
  demo: boolean;
  now: string;
  national: { short: number; shortLastWeek: number; trend: { weeksAgo: number; short: number }[] };
  coverage: { hospitals: number; reporting: number; band: Coverage; updatedAt: string | null };
  unplaced: { total7: number; totalPrev7: number; byType: Counts };
  /** Calm cases Help pointed to 16263 or a clinic, 7 days (missing on older servers). */
  calm?: { available: boolean; total7: number; helpline7: number; clinic7: number; totalPrev7: number };
  divisions: Division[];
  districts: District[];
  support: { districtId: string; add: number; weeks: 2 | 4; sendTo: { districtId: string; spare: number; km: number } | null }[];
  massCasualty: MassAlert[];
}

export interface RadarHospital {
  id: string;
  nameBn: string;
  nameEn: string;
  kind: "government" | "private";
  districtId: string;
  demo: boolean;
  district?: { nameBn: string; nameEn: string; divisionId: string | null };
  icuBeds: number;
  icuFree: number;
  updatedAt: string | null;
  reporting: boolean;
  /** Missing on servers older than the map's hospital layer. */
  lat?: number;
  lng?: number;
}

/** Cases open right now, added up by district on the server (5 or more; the rest as others). */
export interface LiveCases {
  total: number;
  byLevel: { red: number | null; amber: number | null; green: number | null };
  districts: { districtId: string; count: number }[];
  others: number;
}

async function call<T>(path: string, token: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, ...(init?.headers ?? {}) },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, body);
  return body as T;
}

export const getOverview = (token: string) => call<Overview>("/radar/overview", token);
export const getHospitals = (token: string) => call<{ hospitals: RadarHospital[] }>("/radar/hospitals", token);
export const getLive = (token: string) => call<LiveCases>("/radar/live", token);
export const getDistrictHospitals = (token: string, id: string) =>
  call<{ district: { id: string; nameBn: string; nameEn: string }; hospitals: RadarHospital[] }>(`/radar/districts/${encodeURIComponent(id)}/hospitals`, token);
export const raiseMassCasualty = (token: string, districtId: string, note: string) =>
  call<{ alert: { id: string }; desksRung: number; nearby: Nearby[] }>("/radar/mass-casualty", token, { method: "POST", body: JSON.stringify({ districtId, note }) });
export const endMassCasualty = (token: string, id: string) => call(`/radar/mass-casualty/${id}/end`, token, { method: "POST", body: "{}" });

// ---------------------------------------------------------------- the session on this computer

const KEY = "obhoy.radar.session";

export function loadSession(): Session | null {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? "null") as Session | null;
    return s && s.token && s.expiresAt > Date.now() + 60_000 ? s : null;
  } catch {
    return null;
  }
}
export const saveSession = (s: Session) => localStorage.setItem(KEY, JSON.stringify(s));
export const clearSession = () => localStorage.removeItem(KEY);
