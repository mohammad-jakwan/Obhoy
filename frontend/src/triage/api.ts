// Obhoy Triage talking to the backend. Staff send their token as
// `Authorization: Bearer <jwt>`; it is kept on this computer for one shift.
import { API_URL } from "@/help/api";
import type { EmergencyType } from "@/help/texts";

export { API_URL };

export type Level = "red" | "amber" | "green";
export type Urgency = "emergency" | "urgent" | "routine" | "general";
export type RequestStatus = "waiting" | "accepted" | "redirected" | "timed_out" | "withdrawn";
export type CaseStatus = "asking" | "accepted" | "arrived" | "no_answer" | "no_hospital" | "hold_expired" | "cancelled";
/** The desk's order, the same as Help's chips: A+ B+ O+ AB+ / A- B- O- AB-. */
export const BLOOD_GROUPS = ["A+", "B+", "O+", "AB+", "A-", "B-", "O-", "AB-"] as const;

export interface Session {
  token: string;
  /** When the token stops working (ms since 1970). */
  expiresAt: number;
  user: { id: string; role: "HOSPITAL_STAFF" | "ADMIN"; hospitalId: string | null; displayName: string };
}

export interface Me {
  displayName: string;
  role: "HOSPITAL_STAFF" | "ADMIN";
  hospital: { id: string; nameBn: string; nameEn: string; kind: "government" | "private"; lat?: number; lng?: number } | null;
}

/** The desk's own hospital at a glance (GET /triage/desk). */
export interface Desk {
  id: string;
  nameBn: string;
  nameEn: string;
  kind: "government" | "private";
  phone: string;
  lat: number;
  lng: number;
  pricesPublished: boolean;
  units: { unit: string; totalBeds: number; freeBeds: number; updatedAt: string }[];
  specialists: { specialty: string; onDuty: boolean; updatedAt: string }[];
  equipment: { equipment: string; working: boolean; updatedAt: string }[];
  blood: { group: string; bags: number; label: StockLabel; updatedAt: string }[];
  antivenomVials: number;
  antivenomUpdatedAt: string | null;
  prices: { emergencyType: EmergencyType; depositBdt: number; minBdt: number; maxBdt: number; updatedAt: string }[];
  /** This hospital's named doctors, on duty first (missing on older servers; empty until the doctors migration). */
  doctors?: Doctor[];
  doctorsReady?: boolean;
  acceptedToday: number;
  avgAnswerSeconds: number | null;
  /** Mass casualty alerts for this hospital's district (missing on older servers). */
  alerts?: { id: string; note: string; createdAt: string; nameBn: string; nameEn: string }[];
}

export type StockLabel = "None" | "Limited" | "Available";

/** A named doctor at the hospital (fictional in the demo). */
export interface Doctor {
  id: string;
  name: string;
  specialty: string;
  onDuty: boolean;
  updatedAt: string;
}

/** Who sees the patient: one of the hospital's doctors, a typed name, or nobody yet. */
export type DoctorPick = { doctorId?: string; doctorName?: string };

/** What a case needs from a hospital (the same rule as the matching). */
export interface Needs {
  specialists: string[];
  equipment: string[];
  units: string[];
  antivenom: boolean;
  blood: string | null;
}

/** Something the hospital lacks for this patient: a bed, a specialist, equipment, blood or antivenom. */
export type Missing = { kind: string; item: string };

export interface DeskRequest {
  id: string;
  hospitalId: string;
  round: number;
  rank: number;
  sentAt: string;
  deadline: string;
  status: RequestStatus;
  readAt: string | null;
  answeredAt: string | null;
  doctorName: string | null;
  redirectReason: string | null;
  unit: string | null;
  missing: Missing[];
  km: number | null;
  tMin: number | null;
  /** Blood asked of the family (newest first), with their answer once given. */
  bloodRequests: { at: string; group: string | null; bags: number; reply?: { answer: "coming" | "none"; at: string } | null }[];
  case: {
    id: string;
    createdAt: string;
    lang: "bn" | "en";
    type: EmergencyType;
    level: Level;
    red: boolean;
    /** The AI's own reading of the family's words; null when there were no words or no answer. */
    aiUrgency: Urgency | null;
    ai: null | {
      why: { en: string; bn: string } | null;
      raisedBySafetyNet?: boolean;
      source?: string;
      type?: EmergencyType | null;
      modelUrgency?: Urgency | "unsure";
    };
    danger: Record<string, boolean>;
    bleeding: boolean;
    /** "A+" ... "O-", "unknown", or null when not bleeding. */
    bloodGroup: string | null;
    /** A hospital's ask for the blood group (newest), and the family's answer once given. */
    /** The family's phone, moving live: only for the hospital that took the patient, while on the way. */
    live?: { lat: number; lng: number; at: string } | null;
    bloodGroupAsk?: { at: string; here: boolean; answered: boolean; answer: string | null; answeredAt: string | null } | null;
    freeText: string | null;
    lat: number;
    lng: number;
    needs?: Needs;
    phone: string | null;
    status: CaseStatus;
    match: "full" | "partial" | "none" | null;
    acceptedAt: string | null;
    acceptedUnit: string | null;
    doctorName: string | null;
    holdUntil: string | null;
    arrivedAt: string | null;
    area: { id: string; nameBn: string; nameEn: string } | null;
    compatibleBags: number | null;
    compatibleLabel: StockLabel | null;
    acceptedHere: boolean;
    /** Why the desk should look twice; empty once a nurse has changed the case (missing on older servers). */
    check?: CheckReason[];
    /** Help said "This may not be an emergency" and the family chose a hospital anyway. */
    askedForHospital?: boolean;
    /** The latest change a desk made to the level or type (missing on older servers). */
    deskChange?: DeskChange | null;
    /** Danger words in the family's message, as they wrote them. */
    dangerWords?: string[];
    /** The family said "No" to the right-now question asked after a danger word. */
    wordsDenied?: boolean;
  };
}

export type CheckReason = "unsure" | "other" | "clash";

export interface DeskChange {
  at: string;
  hospitalId: string;
  from: { level: Level; type: EmergencyType };
  to: { level: Level; type: EmergencyType };
  reason: string;
  /** Made by this hospital's desk. */
  here: boolean;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly body: { error?: string; reason?: string; [k: string]: unknown },
  ) {
    super(body.error ?? `HTTP ${status}`);
  }
}

async function call<T>(path: string, token: string | null, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init?.headers ?? {}),
    },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, body);
  return body as T;
}

const post = <T>(path: string, token: string, body: unknown = {}) => call<T>(path, token, { method: "POST", body: JSON.stringify(body) });

export async function signIn(email: string, password: string): Promise<Session> {
  const r = await call<{ token: string; expiresInSeconds: number; user: Session["user"] }>("/auth/login", null, {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
  return { token: r.token, expiresAt: Date.now() + r.expiresInSeconds * 1000, user: r.user };
}

export const getMe = (token: string) => call<Me>("/triage/me", token);
export const getDesk = (token: string) => call<Desk>("/triage/desk", token);
/** Save blood bags per group and antivenom vials (the existing stock route). */
export const saveStock = (token: string, hospitalId: string, blood: { group: string; bags: number }[], antivenomVials: number) =>
  call(`/triage/hospitals/${hospitalId}/stock`, token, { method: "PUT", body: JSON.stringify({ blood, antivenomVials }) });
/** Set free beds per unit; Radar is told at once. */
export const saveBeds = (token: string, hospitalId: string, units: { unit: string; freeBeds: number }[]) =>
  call(`/triage/hospitals/${hospitalId}/beds`, token, { method: "PUT", body: JSON.stringify({ units }) });
export const getRequests = (token: string) =>
  // serverTime is missing on servers older than the Triage desk API.
  call<{ serverTime?: string; requests: DeskRequest[]; unread: number | null }>("/triage/requests", token);
export const markRead = (token: string, id: string) => post(`/triage/requests/${id}/read`, token);
export const accept = (token: string, id: string, pick: DoctorPick) =>
  post<{ status: "accepted"; holdUntil: string }>(`/triage/requests/${id}/accept`, token, pick);
/** Forward: the next best hospital is asked at once (asked 0: nobody left to ask). */
export const redirect = (token: string, id: string, reason: string) => post<{ status: string; asked?: number }>(`/triage/requests/${id}/redirect`, token, { reason });
export const arrived = (token: string, id: string) => post(`/triage/requests/${id}/arrived`, token);
/** A nurse sets the level and type, with a reason; the family and Radar update at once. */
export const changeCase = (token: string, id: string, level: Level, type: EmergencyType, reason: string) =>
  post(`/triage/requests/${id}/change`, token, { level, type, reason });
/** Ask the family for the patient's blood group; their answer comes back live. */
export const askBloodGroup = (token: string, id: string) => post(`/triage/requests/${id}/blood-group`, token, {});

/** The road route from the patient to this hospital (OSRM, cached per case); null: draw a straight line. */
export type RoadRoute = { points: [number, number][]; km: number; minutes: number; source: "osrm" };
export const getRoute = (token: string, id: string) => call<{ route: RoadRoute | null }>(`/triage/requests/${id}/route`, token);

export const requestBlood = (token: string, id: string, bags: number, group?: string) =>
  post(`/triage/requests/${id}/blood`, token, group ? { bags, group } : { bags });

// ---------------------------------------------------------------- the session on this computer

const KEY = "obhoy.triage.session";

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
