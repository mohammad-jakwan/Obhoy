// What happens when a family presses send: check the input, find the
// hospitals (medical check, Suitability Score, bed chances from the AI or
// Obhoy's estimate), and save the case; the database then sends the nearest
// free ambulance for a red case and asks round 1.
import { createHash, randomBytes } from 'node:crypto';
import {
  DANGER_QUESTIONS,
  assessDanger,
  isBloodAnswer,
  isEmergencyType,
  isUrgency,
  type BloodAnswer,
} from './catalog';
import { forecastBeds } from './ai';
import { haversineKm } from './geo';
import { isFamilyPhone, normalisePhone } from './phone';
import { buildPlan } from './plan';
import { rpc } from './db';
import { secretKey } from './supabase-keys';
import { broadcast, topic } from './realtime';
import type { Area, Classification, District, Hospital } from './types';

const ALPHABET = 'abcdefghijkmnpqrstuvwxyz23456789';
export function newCode(): string {
  const bytes = randomBytes(12);
  return [...bytes].map((b) => ALPHABET[b % ALPHABET.length]).join('');
}

/**
 * A one-way key for the sender, so the database can limit how many reports one
 * sender makes (30 in 10 minutes, off in demo mode). It is a salted hash of
 * the address the request came from, never the address itself, and is kept
 * for one day. Vercel sets x-forwarded-for itself. Offline mode has no limit.
 */
export function senderKey(headers: Headers): string | null {
  if (process.env.OBHOY_MODE === 'offline') return null;
  const ip = (headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || (headers.get('x-real-ip') ?? '').trim();
  if (!ip) return null;
  return createHash('sha256').update(`obhoy-sender:${secretKey() ?? ''}:${ip}`).digest('hex');
}

export type CreateResult = { ok: true; code: string } | { ok: false; status: number; error: string };

function cleanAi(x: unknown): Classification | null {
  if (!x || typeof x !== 'object') return null;
  const a = x as Record<string, unknown>;
  if (!isEmergencyType(a.suggested_type) || !isUrgency(a.urgency)) return null;
  const confidence = typeof a.confidence === 'number' && a.confidence >= 0 && a.confidence <= 1 ? a.confidence : null;
  if (confidence === null) return null;
  const reasons = Array.isArray(a.reasons) ? a.reasons.filter((r): r is string => typeof r === 'string').map((r) => r.slice(0, 40)).slice(0, 5) : [];
  return {
    suggested_type: a.suggested_type,
    urgency: a.urgency,
    confidence: Math.round(confidence * 100) / 100,
    ...(typeof a.lead === 'number' && a.lead >= 0 && a.lead <= 1 ? { lead: Math.round(a.lead * 100) / 100 } : {}),
    ...(typeof a.urgency_confidence === 'number' && a.urgency_confidence >= 0 && a.urgency_confidence <= 1
      ? { urgency_confidence: Math.round(a.urgency_confidence * 100) / 100 }
      : {}),
    reasons,
    source: a.source === 'ai' ? 'ai' : 'rules',
    model: typeof a.model === 'string' ? a.model.slice(0, 80) : '',
  };
}

export async function createEmergency(input: unknown, client: string | null = null): Promise<CreateResult> {
  const b = (input ?? {}) as Record<string, unknown>;
  const lang = b.lang === 'en' ? 'en' : b.lang === 'bn' ? 'bn' : null;
  if (!lang) return { ok: false, status: 400, error: 'lang' };
  if (!isEmergencyType(b.type)) return { ok: false, status: 400, error: 'type' };
  const type = b.type;
  if (b.consent !== true) return { ok: false, status: 400, error: 'consent' };
  const phone = normalisePhone(String(b.phone ?? ''));
  if (!isFamilyPhone(phone)) return { ok: false, status: 400, error: 'phone' };

  const rawDanger = (b.danger && typeof b.danger === 'object' ? b.danger : {}) as Record<string, unknown>;
  const danger = Object.fromEntries(DANGER_QUESTIONS[type].map((q) => [q.id, rawDanger[q.id] === true]));
  const { red, bleeding } = assessDanger(type, danger);
  let bloodGroup: BloodAnswer | null = null;
  if (bleeding) {
    if (!isBloodAnswer(b.bloodGroup)) return { ok: false, status: 400, error: 'blood' };
    bloodGroup = b.bloodGroup;
  }

  const [areasRes, snap] = await Promise.all([
    rpc<{ areas: Area[]; districts: District[] }>('api_areas'),
    rpc<{ hospitals: Hospital[] }>('api_snapshot'),
  ]);
  const loc = (b.location ?? {}) as Record<string, unknown>;
  let lat: number;
  let lng: number;
  let areaId: string | null = null;
  let districtId: string | null = null;
  if (typeof loc.areaId === 'string') {
    const area = areasRes.areas.find((a) => a.id === loc.areaId);
    if (!area) return { ok: false, status: 400, error: 'area' };
    ({ lat, lng } = area);
    areaId = area.id;
    districtId = area.district_id;
  } else if (typeof loc.lat === 'number' && typeof loc.lng === 'number' && loc.lat > 20 && loc.lat < 27 && loc.lng > 87 && loc.lng < 93) {
    lat = loc.lat;
    lng = loc.lng;
    const nearestArea = [...areasRes.areas].sort((x, y) => haversineKm(lat, lng, x.lat, x.lng) - haversineKm(lat, lng, y.lat, y.lng))[0];
    const nearestDistrict = [...areasRes.districts].sort((x, y) => haversineKm(lat, lng, x.lat, x.lng) - haversineKm(lat, lng, y.lat, y.lng))[0];
    districtId = nearestArea && haversineKm(lat, lng, nearestArea.lat, nearestArea.lng) < 25 ? nearestArea.district_id : (nearestDistrict?.id ?? null);
  } else {
    return { ok: false, status: 400, error: 'location' };
  }

  const ai = cleanAi(b.ai);
  const typeSource = b.typeSource === 'ai' && ai && ai.suggested_type === type ? 'ai' : 'tile';
  const plan = await buildPlan({ hospitals: snap.hospitals, lat, lng, type, bleeding, bloodGroup, now: new Date(), forecast: (items) => forecastBeds(items) });
  const code = newCode();

  const res = await rpc<{ ok: boolean; code: string; asked: string[] }>('api_create_emergency', {
    code,
    lang,
    type,
    type_source: typeSource,
    ai: ai ? { ...ai, bed_model: plan.bedModel } : null,
    urgency: ai?.urgency ?? (red ? 'emergency' : null),
    danger,
    red,
    bleeding,
    blood_group: bloodGroup,
    area_id: areaId,
    district_id: districtId,
    lat,
    lng,
    phone,
    consent: true,
    match: plan.match,
    plan: plan.plan,
    skipped: plan.skipped,
    nearest_er: plan.nearestEr,
    t_max: plan.tMax,
    ...(client ? { client } : {}),
  });
  if (!res.ok && (res as { error?: string }).error === 'too_many') return { ok: false, status: 429, error: 'too_many' };
  if (!res.ok) return { ok: false, status: 500, error: 'save' };
  await broadcast([topic.emergency(code), topic.radar(), ...(res.asked ?? []).map((h) => topic.hospital(h))]);
  return { ok: true, code };
}
