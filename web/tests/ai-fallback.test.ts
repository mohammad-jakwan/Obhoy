import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { classifyText, estimateDistricts, forecastBeds, forecastDistricts } from '../src/lib/ai';
import { rulesClassify } from '../src/lib/rules-classifier';
import type { BedItem } from '../src/lib/plan';

const json = (body: unknown, status = 200) =>
  (async () => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })) as unknown as typeof fetch;
const hang = (async (_url: string, init?: RequestInit) =>
  new Promise((_, reject) => init?.signal?.addEventListener('abort', () => reject(new Error('aborted'))))) as unknown as typeof fetch;

const items: BedItem[] = [
  { hospital_id: 'a', unit: 'icu', free_beds: 2, total_beds: 8, minutes_since_update: 30, eta_min: 10, hour: 3 },
  { hospital_id: 'b', unit: 'emergency', free_beds: 1, total_beds: 10, minutes_since_update: null, eta_min: 20, hour: 3 },
];

describe('AI service with fallbacks', () => {
  beforeEach(() => {
    process.env.OBHOY_AI_URL = 'http://ai.test';
  });
  afterEach(() => {
    delete process.env.OBHOY_AI_URL;
  });

  it('uses the AI when it answers well', async () => {
    const r = await classifyText('chest pain', json({ type: 'heart', urgency: 'emergency', confidence: 0.91, reasons: ['chest pain'], model: 'm1' }));
    expect(r).toMatchObject({ suggested_type: 'heart', source: 'ai', confidence: 0.91, reasons: ['chest pain'] });
  });

  it('falls back to the keyword rules when the AI is off', async () => {
    delete process.env.OBHOY_AI_URL;
    expect((await classifyText('buke betha, ghamche')).source).toBe('rules');
  });

  it('falls back when the AI answers wrongly', async () => {
    for (const bad of [{ type: 'flu', urgency: 'emergency', confidence: 0.5, reasons: [] }, { type: 'heart', urgency: 'emergency', confidence: 3, reasons: [] }, { nope: 1 }]) {
      expect((await classifyText('chest pain', json(bad))).source).toBe('rules');
    }
    expect((await classifyText('chest pain', json({}, 500))).source).toBe('rules');
  });

  it('gives up on a slow AI after 2 seconds', async () => {
    const t0 = Date.now();
    const r = await classifyText('chest pain', hang);
    expect(r.source).toBe('rules');
    expect(Date.now() - t0).toBeLessThan(2600);
  });

  it('bed forecast: AI values when valid, estimate per item when not', async () => {
    const ok = await forecastBeds(items, json({ model: 'b1', p_free: [0.7, 0.4] }));
    expect(ok.values).toEqual([0.7, 0.4]);
    expect(ok.sources).toEqual(['ai', 'ai']);
    const half = await forecastBeds(items, json({ model: 'b1', p_free: [0.7, 'x'] }));
    expect(half.sources).toEqual(['ai', 'estimate']);
    const wrongLength = await forecastBeds(items, json({ p_free: [0.7] }));
    expect(wrongLength.sources).toEqual(['estimate', 'estimate']);
    const slow = await forecastBeds(items, hang);
    expect(slow.sources).toEqual(['estimate', 'estimate']);
  });

  it('district forecast falls back to the 14-day average', async () => {
    const history = Array.from({ length: 28 }, (_, i) => ({ district_id: 'dhaka', day: `2026-11-${String(i + 1).padStart(2, '0')}`, total: 10, unplaced: 1 }));
    const fb = await forecastDistricts(history, '2026-12-15', 7, json({ forecasts: [{ district: 'dhaka' }] }));
    expect(fb.source).toBe('estimate');
    expect(fb.days).toHaveLength(7);
    expect(fb.days[0]).toMatchObject({ district_id: 'dhaka', date: '2026-12-15', expected: 10 });
    const ai = await forecastDistricts(history, '2026-12-15', 7, json({ model: 'd1', forecasts: [{ district: 'dhaka', date: '2026-12-15', expected: 9, low: 6, high: 12, expected_unplaced: 1 }] }));
    expect(ai.source).toBe('ai');
  });

  it('estimateDistricts makes 7 days per district', () => {
    const f = estimateDistricts([{ district_id: 'a', day: '2026-12-01', total: 4, unplaced: 0 }, { district_id: 'b', day: '2026-12-01', total: 0, unplaced: 0 }], '2026-12-15');
    expect(f.days).toHaveLength(14);
  });
});

describe('keyword rules', () => {
  it('reads Bangla, English and Banglish', () => {
    expect(rulesClassify('মায়ের বুকে ব্যথা, ঘামছেন').suggested_type).toBe('heart');
    expect(rulesClassify('my wife is pregnant and bleeding').suggested_type).toBe('maternal');
    expect(rulesClassify('baccha r onek jor, khichuni').suggested_type).toBe('child');
    expect(rulesClassify('road accident, matha fete geche').suggested_type).toBe('injury');
    expect(rulesClassify('ডেঙ্গু, প্লাটিলেট কমে গেছে').suggested_type).toBe('dengue');
    // words apart still count ("বুকে প্রচণ্ড ব্যথা")
    expect(rulesClassify('বাবার বুকে প্রচণ্ড ব্যথা, খুব ঘামছেন').suggested_type).toBe('heart');
    expect(rulesClassify('he has a tight chest').suggested_type).toBe('heart');
    expect(rulesClassify('বাচ্চা বুকের দুধ খাচ্ছে না, খুব জ্বর').suggested_type).toBe('child');
  });
  it('gives the words that matched as reasons', () => {
    expect(rulesClassify('he has chest pain').reasons).toContain('chest pain');
  });
  it('matches Latin words whole, so "joruri" is not fever', () => {
    expect(rulesClassify('joruri').suggested_type).toBe('other');
  });
  it('estimates urgency', () => {
    expect(rulesClassify('she is unconscious').urgency).toBe('emergency');
    expect(rulesClassify('how to prevent dengue?').urgency).toBe('general');
    expect(rulesClassify('small burn on my finger').urgency).toBe('routine');
  });
});
