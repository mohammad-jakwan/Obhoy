import { describe, expect, it } from 'vitest';
import { estimatePFree, suitability } from '../src/lib/score';
import { haversineKm, travelMinutes, ambulancePosition } from '../src/lib/geo';

describe('Suitability Score', () => {
  it('is 0.5 × (1 − t/t_max) + 0.3 × p_free + 0.2 × (1 − load)', () => {
    expect(suitability({ t: 10, tMax: 40, pFree: 0.8, erLoad: 0.5 })).toBeCloseTo(0.5 * 0.75 + 0.3 * 0.8 + 0.2 * 0.5, 10);
  });
  it('uses at least 10 minutes for t_max', () => {
    expect(suitability({ t: 5, tMax: 6, pFree: 1, erLoad: 0 })).toBeCloseTo(0.5 * 0.5 + 0.3 + 0.2, 10);
  });
  it('closer is better when everything else is equal', () => {
    const a = suitability({ t: 5, tMax: 60, pFree: 0.7, erLoad: 0.5 });
    const b = suitability({ t: 25, tMax: 60, pFree: 0.7, erLoad: 0.5 });
    expect(a).toBeGreaterThan(b);
  });
  it('stays between 0 and 1', () => {
    expect(suitability({ t: 999, tMax: 10, pFree: 2, erLoad: -1 })).toBeLessThanOrEqual(1);
    expect(suitability({ t: 999, tMax: 10, pFree: -2, erLoad: 2 })).toBeGreaterThanOrEqual(0);
  });
});

describe("Obhoy's bed-chance estimate", () => {
  const base = { unit: 'icu' as const, free_beds: 2, total_beds: 8, minutes_since_update: 30, eta_min: 15 };
  it('is 0 with no free bed', () => {
    expect(estimatePFree({ ...base, free_beds: 0 })).toBe(0);
  });
  it('falls as the trip gets longer, or the bed count gets older', () => {
    expect(estimatePFree({ ...base, eta_min: 60 })).toBeLessThan(estimatePFree(base));
    expect(estimatePFree({ ...base, minutes_since_update: 180 })).toBeLessThan(estimatePFree(base));
  });
  it('rises with more free beds', () => {
    expect(estimatePFree({ ...base, free_beds: 4 })).toBeGreaterThan(estimatePFree(base));
  });
  it('treats an unknown update time as an hour old', () => {
    expect(estimatePFree({ ...base, minutes_since_update: null })).toBeCloseTo(estimatePFree({ ...base, minutes_since_update: 60 }), 10);
  });
  it('is a probability', () => {
    for (const eta of [0, 5, 30, 120, 600]) {
      const p = estimatePFree({ ...base, eta_min: eta });
      expect(p).toBeGreaterThanOrEqual(0);
      expect(p).toBeLessThanOrEqual(1);
    }
  });
});

describe('distance and travel time', () => {
  it('travel time is km × 1.35 at 15 km/h', () => {
    expect(travelMinutes(10)).toBeCloseTo(54, 10);
  });
  it('Aftabnagar to the clinic next door is about 5 minutes', () => {
    expect(travelMinutes(haversineKm(23.7667, 90.4469, 23.774, 90.45))).toBeGreaterThan(4);
    expect(travelMinutes(haversineKm(23.7667, 90.4469, 23.774, 90.45))).toBeLessThan(6);
  });
});

describe('simulated ambulance', () => {
  const trip = {
    from: { lat: 0, lng: 0 },
    patient: { lat: 1, lng: 1 },
    depart_at: '2026-12-15T03:00:00Z',
    pickup_at: '2026-12-15T03:10:00Z',
    to: { lat: 2, lng: 2 },
    leave_at: '2026-12-15T03:10:00Z',
    arrive_at: '2026-12-15T03:30:00Z',
  };
  it('moves from its base to the patient, then to the hospital', () => {
    const at = (iso: string) => ambulancePosition(trip, Date.parse(iso));
    expect(at('2026-12-15T03:05:00Z')).toMatchObject({ lat: 0.5, leg: 'to_patient' });
    expect(at('2026-12-15T03:20:00Z')).toMatchObject({ lat: 1.5, leg: 'to_hospital' });
    expect(at('2026-12-15T03:40:00Z')).toMatchObject({ lat: 2, leg: 'arrived' });
  });
  it('waits with the patient until a hospital accepts', () => {
    const open = { ...trip, to: undefined, leave_at: undefined, arrive_at: undefined };
    expect(ambulancePosition(open, Date.parse('2026-12-15T03:20:00Z')).leg).toBe('with_patient');
  });
});
