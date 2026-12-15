import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildPlan, type BedForecaster } from '../src/lib/plan';
import { estimatePFree } from '../src/lib/score';
import { hospital } from './fixtures';
import { openLocalDb, callApi } from '../scripts/lib/local-db.mjs';
import type { Hospital } from '../src/lib/types';
import type { PGlite } from '@electric-sql/pglite';

const estimate: BedForecaster = async (items) => ({
  values: items.map((i) => estimatePFree(i)),
  sources: items.map(() => 'estimate' as const),
  model: 'test',
});
const NOW = new Date('2026-12-15T03:10:00+06:00');
const AFTAB = { lat: 23.7667, lng: 90.4469 };

describe('buildPlan with small fixtures', () => {
  const ok = (id: string, lat: number, load = 0.5) =>
    hospital({ id, lat, lng: 90.4469, load, staff: ['emergency_physician'], units: [['emergency', 10, 5]] });

  it('asks the best-scoring hospitals, at most 9 (3 rounds of 3)', async () => {
    const hs = Array.from({ length: 12 }, (_, i) => ok(`h${i}`, 23.7667 + 0.01 * (i + 1)));
    const r = await buildPlan({ hospitals: hs, ...AFTAB, type: 'other', bleeding: false, bloodGroup: null, now: NOW, forecast: estimate });
    expect(r.match).toBe('full');
    expect(r.plan).toHaveLength(9);
    for (let i = 1; i < r.plan.length; i++) expect(r.plan[i - 1].score).toBeGreaterThanOrEqual(r.plan[i].score);
  });

  it('ignores hospitals more than 40 km away', async () => {
    const r = await buildPlan({ hospitals: [ok('far', 23.7667 + 0.5)], ...AFTAB, type: 'other', bleeding: false, bloodGroup: null, now: NOW, forecast: estimate });
    expect(r.match).toBe('none');
    expect(r.plan).toEqual([]);
    expect(r.nearestEr?.hospital_id).toBe('far');
  });

  it('lists nearer hospitals the check ruled out, with why', async () => {
    const near = hospital({ id: 'near', lat: 23.768, lng: 90.4469, units: [['emergency', 4, 2]] });
    const r = await buildPlan({ hospitals: [near, ok('far', 23.80)], ...AFTAB, type: 'other', bleeding: false, bloodGroup: null, now: NOW, forecast: estimate });
    expect(r.plan.map((p) => p.hospital_id)).toEqual(['far']);
    expect(r.skipped).toEqual([expect.objectContaining({ hospital_id: 'near', missing: [{ kind: 'specialist', item: 'emergency_physician' }] })]);
  });

  it('with no full match, asks the 3 closest anyway and labels what each lacks', async () => {
    const lacking = (id: string, lat: number) => hospital({ id, lat, lng: 90.4469, units: [['emergency', 4, 2]] });
    const r = await buildPlan({
      hospitals: [lacking('a', 23.77), lacking('b', 23.78), lacking('c', 23.79), lacking('d', 23.80)],
      ...AFTAB, type: 'other', bleeding: false, bloodGroup: null, now: NOW, forecast: estimate,
    });
    expect(r.match).toBe('partial');
    expect(r.plan.map((p) => p.hospital_id)).toEqual(['a', 'b', 'c']);
    expect(r.plan.every((p) => p.missing.length > 0)).toBe(true);
  });

  it('records where each bed chance came from', async () => {
    const mixed: BedForecaster = async (items) => ({ values: items.map(() => 0.5), sources: items.map((_, i) => (i === 0 ? 'ai' : 'estimate')), model: 'm' });
    const r = await buildPlan({ hospitals: [ok('x', 23.77), ok('y', 23.78)], ...AFTAB, type: 'other', bleeding: false, bloodGroup: null, now: NOW, forecast: mixed });
    expect(new Set(r.plan.map((p) => p.p_source))).toEqual(new Set(['ai', 'estimate']));
  });

  it('never uses cost to rank', async () => {
    const cheap = ok('cheap', 23.79);
    const dear = { ...ok('dear', 23.79), prices: [{ emergency_type: 'other' as const, deposit_bdt: 99999, min_bdt: 1, max_bdt: 2 }] };
    const r = await buildPlan({ hospitals: [dear, cheap], ...AFTAB, type: 'other', bleeding: false, bloodGroup: null, now: NOW, forecast: estimate });
    expect(r.plan[0].score).toBe(r.plan[1].score);
  });
});

describe('the demo story, on the real fictional seed', () => {
  let db: PGlite;
  let hospitals: Hospital[];
  beforeAll(async () => {
    db = (await openLocalDb()).db;
    hospitals = (await callApi<{ hospitals: Hospital[] }>(db, 'api_snapshot', {})).hospitals;
  }, 30_000);
  afterAll(async () => db?.close());

  it('maternal bleeding, B+, in Aftabnagar: Nilachal first; Rupshi and Mayer Achol skipped with reasons', async () => {
    const r = await buildPlan({ hospitals, ...AFTAB, type: 'maternal', bleeding: true, bloodGroup: 'B+', now: new Date(), forecast: estimate });
    expect(r.match).toBe('full');
    expect(r.plan[0].hospital_id).toBe('nilachal');
    const skipped = Object.fromEntries(r.skipped.map((s) => [s.hospital_id, s.missing]));
    expect(skipped.rupshi).toEqual([{ kind: 'specialist', item: 'anaesthetist' }]);
    expect(skipped.mayerachol).toEqual([{ kind: 'blood_bank', item: 'blood_bank' }]);
  });

  it('maternal without bleeding: Mayer Achol can take it', async () => {
    const r = await buildPlan({ hospitals, ...AFTAB, type: 'maternal', bleeding: false, bloodGroup: null, now: new Date(), forecast: estimate });
    expect(r.plan.map((p) => p.hospital_id)).toContain('mayerachol');
  });

  it('stroke goes only to the neuro hospital with a CT scan', async () => {
    const r = await buildPlan({ hospitals, ...AFTAB, type: 'stroke', bleeding: false, bloodGroup: null, now: new Date(), forecast: estimate });
    expect(r.plan.map((p) => p.hospital_id)).toEqual(['prantik']);
  });

  it('burns go only to the one burn unit', async () => {
    const r = await buildPlan({ hospitals, lat: 23.6238, lng: 90.5, type: 'burns', bleeding: false, bloodGroup: null, now: new Date(), forecast: estimate });
    expect(r.plan.map((p) => p.hospital_id)).toEqual(['buriganga']);
  });

  it('Shariatpur and Agrabad have no hospital within 40 km', async () => {
    for (const where of [{ lat: 23.2423, lng: 90.4348 }, { lat: 22.326, lng: 91.812 }]) {
      const r = await buildPlan({ hospitals, ...where, type: 'injury', bleeding: false, bloodGroup: null, now: new Date(), forecast: estimate });
      expect(r.match).toBe('none');
      expect(r.nearestEr).not.toBeNull();
    }
  });
});
