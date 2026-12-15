// Shapes of the JSON the api_* SQL functions return.
import type { BloodAnswer, BloodGroup, EmergencyType, Equipment, Specialty, Unit, Urgency } from './catalog';

export interface UnitRow { unit: Unit; total_beds: number; free_beds: number; updated_at: string }
export interface StaffRow { specialty: Specialty; on_duty: boolean }
export interface EquipmentRow { equipment: Equipment; working: boolean }
export interface BloodRow { blood_group: BloodGroup; bags: number }
export interface PriceRow { emergency_type: EmergencyType; deposit_bdt: number; min_bdt: number; max_bdt: number }

export interface HospitalBrief {
  id: string;
  name_bn: string;
  name_en: string;
  kind: 'government' | 'private';
  district_id: string;
  address_bn: string;
  address_en: string;
  lat: number;
  lng: number;
  phone: string;
}

export interface Hospital extends HospitalBrief {
  er_load: number;
  prices_published: boolean;
  updated_at: string;
  units: UnitRow[];
  staff: StaffRow[];
  equipment: EquipmentRow[];
  blood: BloodRow[];
  prices: PriceRow[];
}

export interface Area { id: string; district_id: string; name_bn: string; name_en: string; lat: number; lng: number }
export interface District { id: string; name_bn: string; name_en: string; lat: number; lng: number }

export type MissingKind = 'specialist' | 'equipment' | 'bed' | 'blood_bank' | 'blood';
export interface Missing { kind: MissingKind; item: string }

export type PSource = 'ai' | 'estimate';

export interface PlanItem {
  hospital_id: string;
  unit: Unit | null;
  score: number;
  t_min: number;
  km: number;
  p_free: number;
  p_source: PSource;
  missing: Missing[];
}

export interface SkippedItem { hospital_id: string; t_min: number; km: number; missing: Missing[] }
export interface NearestEr { hospital_id: string; t_min: number; km: number }

/** What the AI (or the fallback rules) said about the family's words. */
export interface Classification {
  suggested_type: EmergencyType;
  urgency: Urgency;
  confidence: number;
  /** How far the suggested type is ahead of the runner-up (AI only). */
  lead?: number;
  /** The chance the AI gave the urgency it chose (AI only). */
  urgency_confidence?: number;
  reasons: string[];
  source: 'ai' | 'rules';
  model: string;
}

export interface Trip {
  from: { lat: number; lng: number };
  patient: { lat: number; lng: number };
  depart_at: string;
  pickup_at: string;
  km: number;
  eta_min: number;
  to?: { lat: number; lng: number; hospital_id: string };
  leave_at?: string;
  arrive_at?: string;
  to_km?: number;
}

export interface AmbulanceView {
  code: string;
  kind: 'basic' | 'ac_oxygen' | 'icu';
  driver_name: string;
  phone: string;
  fare_bdt: number;
  base: { lat: number; lng: number };
  busy: boolean;
  busy_until: string | null;
  trip: Trip | null;
  km?: number;
  eta_min?: number;
}

export type EmergencyStatus = 'asking' | 'accepted' | 'arrived' | 'no_answer' | 'no_hospital' | 'hold_expired';
export type RequestStatus = 'waiting' | 'accepted' | 'redirected' | 'timed_out' | 'withdrawn';

export interface FamilyRequest {
  id: string;
  round: number;
  rank: number;
  status: RequestStatus;
  sent_at: string;
  deadline: string;
  answered_at: string | null;
  doctor_name: string | null;
  redirect_reason: string | null;
  unit: Unit | null;
  missing: Missing[];
  score: number | null;
  t_min: number | null;
  km: number | null;
  p_free: number | null;
  p_source: PSource | null;
  hospital: HospitalBrief;
  prices_published: boolean;
  price: { deposit_bdt: number; min_bdt: number; max_bdt: number } | null;
}

export interface TimelineEvent { at: string; kind: string; data: Record<string, unknown> }

export interface FamilyEmergency {
  code: string;
  created_at: string;
  lang: 'bn' | 'en';
  type: EmergencyType;
  type_source: 'tile' | 'ai' | 'seed';
  ai: Classification | null;
  urgency: Urgency | null;
  danger: Record<string, boolean>;
  red: boolean;
  bleeding: boolean;
  blood_group: BloodAnswer | null;
  area: { id: string; district_id: string; name_bn: string; name_en: string } | null;
  district_id: string | null;
  lat: number;
  lng: number;
  phone_tail: string | null;
  status: EmergencyStatus;
  match: 'full' | 'partial' | 'none';
  round: number;
  max_rounds: number;
  round_deadline: string | null;
  round_seconds: number;
  demo_mode: boolean;
  accepted: { hospital_id: string; doctor_name: string; unit: Unit | null; accepted_at: string; hold_until: string } | null;
  arrived_at: string | null;
  closed_at: string | null;
  closed_reason: 'no_hospital_40km' | 'no_answer' | null;
  skipped: (SkippedItem & { hospital: HospitalBrief })[];
  nearest_er: (NearestEr & { hospital: HospitalBrief }) | null;
}

export interface FamilyView {
  ok: true;
  now: string;
  ticked: { changed: boolean; code?: string; hospitals?: string[] };
  emergency: FamilyEmergency;
  requests: FamilyRequest[];
  ambulance: AmbulanceView | null;
  other_ambulances: AmbulanceView[];
  timeline: TimelineEvent[];
}

export interface DeskItem {
  request_id: string;
  round: number;
  rank: number;
  status: RequestStatus;
  sent_at: string;
  deadline: string;
  answered_at: string | null;
  doctor_name: string | null;
  redirect_reason: string | null;
  unit: Unit | null;
  missing: Missing[];
  score: number | null;
  t_min: number | null;
  km: number | null;
  p_free: number | null;
  p_source: PSource | null;
  emergency: {
    created_at: string;
    type: EmergencyType;
    red: boolean;
    danger: Record<string, boolean>;
    bleeding: boolean;
    blood_group: BloodAnswer | null;
    urgency: Urgency | null;
    ai: { suggested_type: EmergencyType; urgency: Urgency; confidence: number; source: 'ai' | 'rules' } | null;
    status: EmergencyStatus;
    match: 'full' | 'partial' | 'none';
    area: { id: string; name_bn: string; name_en: string } | null;
    lat: number;
    lng: number;
    hold_until: string | null;
    arrived_at: string | null;
    accepted_here: boolean;
    phone: string | null;
    compatible_bags: number | null;
    ambulance: { code: string; kind: string; driver_name: string; phone: string; trip: Trip | null } | null;
  };
}

export interface DeskView {
  ok: true;
  now: string;
  demo_mode: boolean;
  ticked: { changed: boolean; code?: string; hospitals?: string[] }[];
  hospital: Hospital;
  incoming: DeskItem[];
  accepted: DeskItem[];
  recent: DeskItem[];
}

export interface RadarEmergency {
  created_at: string;
  district_id: string | null;
  area_id: string | null;
  type: EmergencyType;
  red: boolean;
  status: EmergencyStatus;
  match: 'full' | 'partial' | 'none';
  closed_reason: string | null;
  accepted_hospital_id: string | null;
  minutes_to_accept: number | null;
}

export interface RadarRaw {
  ok: true;
  now: string;
  days: number;
  demo_mode: boolean;
  districts: District[];
  areas: Area[];
  hospitals: Hospital[];
  ambulances: { code: string; kind: string; lat: number; lng: number; free: boolean }[];
  emergencies: RadarEmergency[];
  daily: { district_id: string; day: string; total: number; unplaced: number }[];
}

export interface DistrictForecastDay { district_id: string; date: string; expected: number; low: number; high: number; expected_unplaced: number }
export interface DistrictForecast { source: 'ai' | 'estimate'; model: string; days: DistrictForecastDay[] }
