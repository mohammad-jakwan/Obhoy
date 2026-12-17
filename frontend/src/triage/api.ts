// Obhoy Triage talking to the backend. Staff send their token as
// `Authorization: Bearer <jwt>`; it is kept on this computer for one shift.
import { API_URL } from "@/help/api";
import type { EmergencyType } from "@/help/texts";

export { API_URL };

export type Level = "red" | "amber" | "green";
export type Urgency = "emergency" | "urgent" | "routine" | "general";
export type RequestStatus = "waiting" | "accepted" | "redirected" | "timed_out" | "withdrawn";
export type CaseStatus = "asking" | "accepted" | "arrived" | "no_answer" | "no_hospital" | "hold_expired";
export const BLOOD_GROUPS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"] as const;

export interface Session {
  token: string;
  /** When the token stops working (ms since 1970). */
  expiresAt: number;
  user: { id: string; role: "HOSPITAL_STAFF" | "ADMIN"; hospitalId: string | null; displayName: string };
}

export interface Me {
  displayName: string;
  role: "HOSPITAL_STAFF" | "ADMIN";
  hospital: { id: string; nameBn: string; nameEn: string; kind: "government" | "private" } | null;
}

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
  missing: { kind: string; item: string }[];
  km: number | null;
  tMin: number | null;
  bloodRequests: { at: string; group: string | null; bags: number }[];
  case: {
    id: string;
    createdAt: string;
    lang: "bn" | "en";
    type: EmergencyType;
    level: Level;
    red: boolean;
    /** The AI's own reading of the family's words; null when there were no words or no answer. */
    aiUrgency: Urgency | null;
    ai: null | { why: { en: string; bn: string } | null; raisedBySafetyNet?: boolean; source?: string };
    danger: Record<string, boolean>;
    bleeding: boolean;
    /** "A+" ... "O-", "unknown", or null when not bleeding. */
    bloodGroup: string | null;
    freeText: string | null;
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
    compatibleLabel: "None" | "Limited" | "Available" | null;
    acceptedHere: boolean;
  };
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
export const getRequests = (token: string) =>
  // serverTime is missing on servers older than the Triage desk API.
  call<{ serverTime?: string; requests: DeskRequest[]; unread: number | null }>("/triage/requests", token);
export const markRead = (token: string, id: string) => post(`/triage/requests/${id}/read`, token);
export const accept = (token: string, id: string, doctorName: string) =>
  post<{ status: "accepted"; holdUntil: string }>(`/triage/requests/${id}/accept`, token, { doctorName });
export const redirect = (token: string, id: string, reason: string) => post(`/triage/requests/${id}/redirect`, token, { reason });
export const arrived = (token: string, id: string) => post(`/triage/requests/${id}/arrived`, token);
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
