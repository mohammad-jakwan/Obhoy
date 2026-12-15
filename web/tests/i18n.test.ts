import { describe, expect, it } from 'vitest';
import bn from '../messages/bn.json';
import en from '../messages/en.json';
import { placeholders, format } from '../src/lib/i18n-core';
import { DANGER_QUESTIONS, EMERGENCY_TYPES, EQUIPMENT, SPECIALTIES, UNITS, URGENCIES } from '../src/lib/catalog';

const B = bn as Record<string, string>;
const E = en as Record<string, string>;

describe('Bangla and English text lists', () => {
  it('have exactly the same keys', () => {
    expect(Object.keys(B).sort()).toEqual(Object.keys(E).sort());
  });

  it('use the same {placeholders} in every string', () => {
    const bad = Object.keys(E).filter((k) => placeholders(E[k]).join() !== placeholders(B[k]).join());
    expect(bad).toEqual([]);
  });

  it('have no empty strings', () => {
    expect(Object.entries(B).filter(([, v]) => !v.trim())).toEqual([]);
    expect(Object.entries(E).filter(([, v]) => !v.trim())).toEqual([]);
  });

  it('cover every type, urgency, danger question, tip, unit, specialist and piece of equipment', () => {
    const needed = [
      ...EMERGENCY_TYPES.flatMap((t) => [`type.${t}`, `tip.${t}`]),
      ...URGENCIES.map((u) => `urgency.${u}`),
      ...Object.values(DANGER_QUESTIONS).flat().map((q) => `danger.${q.id}`),
      ...UNITS.map((u) => `unit.${u}`),
      ...SPECIALTIES.map((s) => `spec.${s}`),
      ...EQUIPMENT.map((q) => `equip.${q}`),
    ];
    expect(needed.filter((k) => !(k in E))).toEqual([]);
  });

  it('keep the product names in English in both languages', () => {
    for (const k of ['app.help', 'app.triage', 'app.radar']) expect(B[k]).toBe(E[k]);
    expect(E['app.help']).toBe('Obhoy Help');
    expect(E['app.triage']).toBe('Obhoy Triage');
    expect(E['app.radar']).toBe('Obhoy Radar');
  });

  it('Bangla strings are really Bangla (besides product names and credits)', () => {
    const english = Object.keys(B).filter((k) => /[A-Za-z]/.test(B[k]) && !/[ঀ-৿]/.test(B[k]) && !k.startsWith('app.') && k !== 'common.mapCredit' && k !== 'common.switch' && k !== 'common.switchLabel');
    expect(english).toEqual([]);
  });

  it('fills placeholders', () => {
    expect(format(E, 'status.round', { round: 2, max: 3 })).toBe('Round 2 of 3');
    expect(format(B, 'status.round', { round: '২', max: '৩' })).toBe('রাউন্ড ২/৩');
  });
});
