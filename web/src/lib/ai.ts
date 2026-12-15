// Client for Obhoy's own AI service (../ai). Every call has a 2-second limit.
// When the service is off, slow or returns something wrong, the app uses its
// own estimate instead, and records which one it used so the screen can say.
import { AI_TIMEOUT_MS, isEmergencyType, isUrgency } from './catalog';
import { estimatePFree } from './score';
import { rulesClassify } from './rules-classifier';
import type { BedForecast, BedItem } from './plan';
import type { Classification, DistrictForecast, DistrictForecastDay } from './types';

export function aiUrl(): string {
  return (process.env.OBHOY_AI_URL ?? '').trim().replace(/\/+$/, '');
}

async function post(path: string, body: unknown, fetchImpl: typeof fetch = fetch): Promise<unknown> {
  const base = aiUrl();
  if (!base) throw new Error('ai_off');
  const res = await fetchImpl(`${base}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(AI_TIMEOUT_MS),
    cache: 'no-store',
  });
  if (!res.ok) throw new Error(`ai_http_${res.status}`);
  return res.json();
}

const isProb = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x) && x >= 0 && x <= 1;

/** Classify the family's words: the AI if it answers well within 2 s, else the keyword rules. */
export async function classifyText(text: string, fetchImpl?: typeof fetch): Promise<Classification> {
  try {
    const j = (await post('/classify', { text }, fetchImpl)) as Record<string, unknown>;
    const reasons = Array.isArray(j.reasons) ? j.reasons.filter((r): r is string => typeof r === 'string').slice(0, 5) : null;
    if (!isEmergencyType(j.type) || !isUrgency(j.urgency) || !isProb(j.confidence) || !reasons) throw new Error('ai_bad_answer');
    return {
      suggested_type: j.type,
      urgency: j.urgency,
      confidence: Math.round(j.confidence * 100) / 100,
      ...(isProb(j.lead) ? { lead: Math.round(j.lead * 100) / 100 } : {}),
      ...(isProb(j.urgency_confidence) ? { urgency_confidence: Math.round(j.urgency_confidence * 100) / 100 } : {}),
      reasons,
      source: 'ai',
      model: typeof j.model === 'string' ? j.model.slice(0, 80) : 'obhoy-classifier',
    };
  } catch {
    return rulesClassify(text);
  }
}

/** Chance a bed is still free on arrival: AI forecast per hospital when valid, else Obhoy's estimate. */
export async function forecastBeds(items: BedItem[], fetchImpl?: typeof fetch): Promise<BedForecast> {
  const estimate = items.map((it) => estimatePFree(it));
  if (!items.length) return { values: [], sources: [], model: 'obhoy-estimate' };
  try {
    const j = (await post('/forecast/beds', { items }, fetchImpl)) as Record<string, unknown>;
    const p = j.p_free;
    if (!Array.isArray(p) || p.length !== items.length) throw new Error('ai_bad_answer');
    const values = p.map((x, i) => (isProb(x) ? x : estimate[i]));
    const sources = p.map((x) => (isProb(x) ? 'ai' : 'estimate') as 'ai' | 'estimate');
    return { values, sources, model: typeof j.model === 'string' ? j.model.slice(0, 80) : 'obhoy-bed-forecast' };
  } catch {
    return { values: estimate, sources: items.map(() => 'estimate' as const), model: 'obhoy-estimate' };
  }
}

export interface DailyCount { district_id: string; day: string; total: number; unplaced: number }

function addDays(isoDate: string, n: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Obhoy's own district estimate: the average of the last 14 days, with a rough 80% range. */
export function estimateDistricts(history: DailyCount[], startDate: string, days = 7): DistrictForecast {
  const byDistrict = new Map<string, DailyCount[]>();
  for (const h of history) byDistrict.set(h.district_id, [...(byDistrict.get(h.district_id) ?? []), h]);
  const out: DistrictForecastDay[] = [];
  for (const [district_id, rows] of byDistrict) {
    const sorted = [...rows].sort((a, b) => a.day.localeCompare(b.day));
    const last14 = sorted.slice(-14);
    const mean = last14.reduce((n, r) => n + r.total, 0) / Math.max(1, last14.length);
    const last28 = sorted.slice(-28);
    const total28 = last28.reduce((n, r) => n + r.total, 0);
    const unplaced28 = last28.reduce((n, r) => n + r.unplaced, 0);
    const share = (unplaced28 + 0.1) / (total28 + 0.5);
    const spread = 1.28 * Math.sqrt(Math.max(mean, 0.25));
    for (let i = 0; i < days; i++) {
      out.push({
        district_id,
        date: addDays(startDate, i),
        expected: Math.round(mean * 10) / 10,
        low: Math.max(0, Math.round((mean - spread) * 10) / 10),
        high: Math.round((mean + spread) * 10) / 10,
        expected_unplaced: Math.round(mean * share * 10) / 10,
      });
    }
  }
  return { source: 'estimate', model: 'obhoy-14-day-average', days: out };
}

/** 7-day district forecast: the AI if it answers well within 2 s, else the 14-day average. */
export async function forecastDistricts(history: DailyCount[], startDate: string, days = 7, fetchImpl?: typeof fetch): Promise<DistrictForecast> {
  try {
    const j = (await post(
      '/forecast/districts',
      { start: startDate, days, history: history.map((h) => ({ district: h.district_id, date: h.day, total: h.total, unplaced: h.unplaced })) },
      fetchImpl,
    )) as Record<string, unknown>;
    const rows = j.forecasts;
    if (!Array.isArray(rows) || rows.length === 0) throw new Error('ai_bad_answer');
    const parsed: DistrictForecastDay[] = rows.map((r) => {
      const x = r as Record<string, unknown>;
      const nums = [x.expected, x.low, x.high, x.expected_unplaced];
      if (typeof x.district !== 'string' || typeof x.date !== 'string' || nums.some((v) => typeof v !== 'number' || !Number.isFinite(v) || v < 0)) {
        throw new Error('ai_bad_answer');
      }
      return {
        district_id: x.district,
        date: x.date,
        expected: x.expected as number,
        low: x.low as number,
        high: x.high as number,
        expected_unplaced: x.expected_unplaced as number,
      };
    });
    return { source: 'ai', model: typeof j.model === 'string' ? j.model.slice(0, 80) : 'obhoy-district-forecast', days: parsed };
  } catch {
    return estimateDistricts(history, startDate, days);
  }
}
