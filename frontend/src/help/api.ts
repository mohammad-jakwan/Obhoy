// Talking to the Obhoy backend (Express + Socket.io). Families never log in.
import type { EmergencyType, Lang } from "./texts";
import type { RoadRoute } from "./ambulance";

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";
export const SOCKET_URL = process.env.NEXT_PUBLIC_SOCKET_URL ?? API_URL;

export type Level = "red" | "amber" | "green";

export interface Assessment {
  type: EmergencyType;
  /** "tile": the family tapped it. "default": words only, no AI yet, so "other". */
  typeSource: "tile" | "default" | "ai";
  /** The AI's reading of the family's words (backend/src/ai); null when there are no words, or it isn't in yet. */
  ai: null | {
    type: EmergencyType | null;
    /** After the danger-word safety net. */
    urgency: "emergency" | "urgent" | "routine" | "general" | "unsure";
    /** What the model itself said. */
    modelUrgency: "emergency" | "urgent" | "routine" | "general" | "unsure";
    why: { en: string; bn: string } | null;
    /** A short name for what it is, e.g. "Headache" (missing when the AI gave none). */
    label?: { en: string; bn: string } | null;
    source: "openrouter" | "gemini" | "groq" | "cerebras" | "obhoy-ai" | "none";
    model: string | null;
    raisedBySafetyNet: boolean;
  };
  /** Already red, so answered at once: ask again (without redFirst) for the AI's line. */
  aiPending: boolean;
  /** Too many requests from this network: no AI this time, the tile's type is used. */
  aiLimited: boolean;
  level: Level;
  red: boolean;
  bleeding: boolean;
  dangerWords: { group: string; words: string; bleeding: boolean }[];
  /** The danger to ask the one right-now question about (missing on older servers). */
  nowQuestion?: string | null;
  /** The family said "No" to it: the words no longer force red. */
  wordsDenied?: boolean;
  /** Stable, a sure AI, no danger sign: Help first offers 16263 or a clinic (missing on older servers). */
  calm?: boolean;
  yes: string[];
  unanswered: string[];
  questions: { id: string; bleeding: boolean }[];
}

export interface Area {
  id: string;
  nameBn: string;
  nameEn: string;
  lat: number;
  lng: number;
  district: { id: string; nameBn: string; nameEn: string };
}

export interface HospitalBrief {
  id: string;
  nameBn: string;
  nameEn: string;
  kind: "government" | "private";
  phone: string;
  addressBn: string;
  addressEn: string;
  lat: number;
  lng: number;
  price: { depositBdt: number; minBdt: number; maxBdt: number } | null;
}

export interface BloodInfo {
  group: string;
  label: "None" | "Limited" | "Available";
  exactBags: number | null;
  compatibleBags: number;
  updatedAt: string | null;
}

export type Missing = { kind: string; item: string };

export interface FamilyStatus {
  code: string;
  createdAt: string;
  serverTime: string;
  lang: Lang;
  type: EmergencyType;
  level: Level;
  red: boolean;
  bleeding: boolean;
  bloodGroup: string | null;
  /** A hospital is asking for the patient's blood group and the family hasn't answered yet. */
  bloodGroupAsk?: { at: string; hospital: { id: string; nameEn: string; nameBn: string } } | null;
  /** Where the patient is; missing on servers older than the status map. */
  lat?: number;
  lng?: number;
  /** The phone's latest GPS point while the case is open (missing on older servers). */
  live?: { lat: number; lng: number; at: string } | null;
  status: "asking" | "accepted" | "arrived" | "no_answer" | "no_hospital" | "hold_expired" | "cancelled";
  match: "full" | "partial" | "none" | null;
  round: number;
  maxRounds: number;
  roundSeconds: number;
  roundDeadline: string | null;
  call999: boolean;
  notice: { title: { en: string; bn: string }; body: { en: string; bn: string } } | null;
  asked: {
    round: number;
    status: "waiting" | "accepted" | "redirected" | "timed_out" | "withdrawn";
    redirectReason: string | null;
    deadline: string;
    km: number | null;
    tMin: number | null;
    missing: Missing[];
    /** Why it is on the list (missing on older cases). */
    reason?: "nearest" | "beds" | "er" | "next_nearest" | null;
    hospital: HospitalBrief;
    blood: BloodInfo | null;
  }[];
  accepted: null | {
    hospital: HospitalBrief;
    doctorName: string | null;
    unit: string | null;
    acceptedAt: string;
    holdUntil: string | null;
    blood: BloodInfo | null;
  };
  arrivedAt: string | null;
  closedAt: string | null;
  nearestEr: null | { hospitalId: string; km: number; tMin: number; hospital: Omit<HospitalBrief, "price"> };
  timeline: { at: string; kind: string; data: Record<string, unknown> }[];
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly body: { error?: string; errorBn?: string; [k: string]: unknown },
  ) {
    super(body.error ?? `HTTP ${status}`);
  }
  /** The message in the family's language, when the server sent one. */
  messageIn(lang: Lang): string | undefined {
    return lang === "bn" ? (this.body.errorBn ?? undefined) : this.body.error;
  }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, body);
  return body as T;
}

export const assess = (body: { type?: EmergencyType; text?: string; lang: Lang; danger?: Record<string, boolean>; redFirst?: boolean }) =>
  call<Assessment>("/cases/assess", { method: "POST", body: JSON.stringify(body) });

export const getAreas = () => call<{ areas: Area[] }>("/places/areas").then((r) => r.areas);

export interface NewCase {
  type: EmergencyType;
  lang: Lang;
  danger: Record<string, boolean>;
  bloodGroup?: string;
  freeText?: string;
  lat: number;
  lng: number;
  areaId?: string;
  phone?: string;
  consent: true;
  /** The tile the family tapped, if any; the server works out how the type was chosen. */
  tile?: EmergencyType;
  /** Help called it calm and the family chose a hospital anyway. */
  askedForHospital?: boolean;
  /** One random id per Send (see HelpApp): a resend returns the first case. */
  sendId?: string;
}

/** A calm case went to the 16263 helpline or a clinic: counted for Radar, nothing personal kept. */
export const countCalm = (body: { choice: "helpline" | "clinic"; type: EmergencyType; lang: Lang; lat?: number; lng?: number; areaId?: string }) =>
  call<{ status: string }>("/cases/calm", { method: "POST", body: JSON.stringify(body) });

/** A resend (same sendId) answers with the first case, unchanged. */
export const sendCase = (body: NewCase) =>
  call<{ code: string; level: Level; status: string }>("/cases", { method: "POST", body: JSON.stringify(body) });

export const getStatus = (code: string) => call<FamilyStatus>(`/cases/${encodeURIComponent(code)}`);

/** The phone's live GPS point while the case is open (about every 10 seconds). */
export const sendLocation = (code: string, p: { lat: number; lng: number; accuracy?: number }) =>
  call<{ saved: boolean }>(`/cases/${encodeURIComponent(code)}/location`, { method: "POST", body: JSON.stringify(p) });

/** The road route to the hospital that accepted (null: draw a straight line). */
export const getRoute = (code: string) => call<{ route: RoadRoute | null }>(`/cases/${encodeURIComponent(code)}/route`);

/** The first-aid card while hospitals are asked: 2 or 3 steps from a draft card, never a diagnosis. */
export interface FirstAidCard {
  id: string;
  title: string;
  steps: string[];
  /** Heavy bleeding only: the tight-band step, kept behind "If the bleeding doesn't stop with firm pressure". */
  ifPressureFails: string | null;
  call999: string;
  disclaimer: string;
  /** Short names, e.g. ["IFRC", "WHO"]. */
  sources: string[];
  wording: "ai" | "card";
  reviewed: boolean;
}
/** card null: cards are switched off on the server; show the one-line tip. */
export const getFirstAid = (code: string, lang: "en" | "bn") =>
  call<{ card: FirstAidCard | null }>(`/cases/${encodeURIComponent(code)}/first-aid?lang=${lang}`);

/** The family cancels the request (after "Are you sure?"). */
export const cancelCase = (code: string) => call<{ status: string }>(`/cases/${encodeURIComponent(code)}/cancel`, { method: "POST", body: "{}" });

/** The family answers the hospital's ask for blood donors: coming, or none found. */
export const answerDonors = (code: string, answer: "coming" | "none") =>
  call<{ answer: string }>(`/cases/${encodeURIComponent(code)}/donors`, { method: "POST", body: JSON.stringify({ answer }) });

/** The family answers a hospital's ask for the blood group: "A+" ... "O-" or "unknown". */
export const answerBloodGroup = (code: string, group: string) =>
  call<{ bloodGroup: string }>(`/cases/${encodeURIComponent(code)}/blood-group`, { method: "POST", body: JSON.stringify({ group }) });
