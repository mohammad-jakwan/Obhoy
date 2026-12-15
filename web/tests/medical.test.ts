import { describe, expect, it } from 'vitest';
import { medicalCheck } from '../src/lib/medical';
import { assessDanger, DONORS, REQUIREMENTS } from '../src/lib/catalog';
import { hospital } from './fixtures';

const noBlood = { bleeding: false, group: null };

describe('medical check', () => {
  it('passes a hospital with every specialist, working equipment and a free bed', () => {
    const h = hospital({ id: 'a', staff: ['obstetrician', 'anaesthetist'], equipment: ['operating_theatre'], units: [['maternity', 10, 2]] });
    const r = medicalCheck(h, 'maternal', noBlood);
    expect(r.pass).toBe(true);
    expect(r.unit?.unit).toBe('maternity');
  });

  it('fails without an anaesthetist on duty, and says so', () => {
    const h = hospital({ id: 'rupshi', staff: ['obstetrician'], equipment: ['operating_theatre'], units: [['maternity', 6, 3]] });
    const r = medicalCheck(h, 'maternal', noBlood);
    expect(r.pass).toBe(false);
    expect(r.missing).toEqual([{ kind: 'specialist', item: 'anaesthetist' }]);
  });

  it('prefers the first listed unit, and falls back to the next', () => {
    const both = hospital({ id: 'b', staff: ['paediatrician'], units: [['emergency', 5, 2], ['picu', 4, 1]] });
    expect(medicalCheck(both, 'child', noBlood).unit?.unit).toBe('picu');
    const fullPicu = hospital({ id: 'c', staff: ['paediatrician'], units: [['emergency', 5, 2], ['picu', 4, 0]] });
    expect(medicalCheck(fullPicu, 'child', noBlood).unit?.unit).toBe('emergency');
  });

  it('fails with no free bed in any listed unit', () => {
    const h = hospital({ id: 'd', staff: ['burn_surgeon'], units: [['burn', 10, 0], ['icu', 5, 0], ['emergency', 9, 9]] });
    const r = medicalCheck(h, 'burns', noBlood);
    expect(r.pass).toBe(false);
    expect(r.missing).toEqual([{ kind: 'bed', item: 'burn,icu' }]);
    expect(r.fallbackUnit).toBe('burn');
  });

  it('needs a CT scan and a neurologist for stroke', () => {
    const h = hospital({ id: 'e', staff: ['neurologist'], units: [['icu', 4, 1]] });
    expect(medicalCheck(h, 'stroke', noBlood).missing).toEqual([{ kind: 'equipment', item: 'ct_scan' }]);
  });

  it('when bleeding, needs a working blood bank with bags the patient can receive', () => {
    const base = { staff: ['obstetrician', 'anaesthetist'] as const, equipment: ['operating_theatre'] as const, units: [['maternity', 10, 2]] as [['maternity', number, number]] };
    const noBank = hospital({ id: 'f', staff: [...base.staff], equipment: [...base.equipment], units: base.units });
    expect(medicalCheck(noBank, 'maternal', { bleeding: true, group: 'B+' }).missing).toEqual([{ kind: 'blood_bank', item: 'blood_bank' }]);

    const bank = hospital({ id: 'g', staff: [...base.staff], equipment: [...base.equipment, 'blood_bank'], units: base.units, blood: [['B+', 2], ['O+', 0]] });
    expect(medicalCheck(bank, 'maternal', { bleeding: true, group: 'B+' }).pass).toBe(true);
    expect(medicalCheck(bank, 'maternal', { bleeding: true, group: 'A+' }).missing).toEqual([{ kind: 'blood', item: 'A+' }]);
    // Unknown group means O−.
    expect(medicalCheck(bank, 'maternal', { bleeding: true, group: 'unknown' }).missing).toEqual([{ kind: 'blood', item: 'unknown' }]);
    const oneONeg = hospital({ id: 'h', staff: [...base.staff], equipment: [...base.equipment, 'blood_bank'], units: base.units, blood: [['O-', 1]] });
    expect(medicalCheck(oneONeg, 'maternal', { bleeding: true, group: 'unknown' }).pass).toBe(true);
  });

  it('follows the requirement table from the brief', () => {
    expect(REQUIREMENTS.injury).toEqual({ specialists: ['surgeon', 'anaesthetist'], equipment: ['operating_theatre', 'xray'], units: ['emergency', 'icu'] });
    expect(REQUIREMENTS.dengue.units).toEqual(['dengue', 'hdu', 'emergency']);
    expect(REQUIREMENTS.other).toEqual({ specialists: ['emergency_physician'], equipment: [], units: ['emergency'] });
  });

  it('donor table: O− gives to all, AB+ receives from all', () => {
    for (const g of Object.keys(DONORS)) expect(DONORS[g as keyof typeof DONORS]).toContain('O-');
    expect(DONORS['AB+']).toHaveLength(8);
    expect(DONORS.unknown).toEqual(['O-']);
  });
});

describe('danger signs', () => {
  it('any yes makes the case red', () => {
    expect(assessDanger('heart', {}).red).toBe(false);
    expect(assessDanger('heart', { 'heart.breath': true }).red).toBe(true);
    expect(assessDanger('heart', { 'heart.breath': false }).red).toBe(false);
  });
  it('bleeding questions ask for the blood group', () => {
    expect(assessDanger('maternal', { 'maternal.bleeding': true }).bleeding).toBe(true);
    expect(assessDanger('maternal', { 'maternal.fits': true }).bleeding).toBe(false);
    expect(assessDanger('dengue', { 'dengue.bleeding': true }).bleeding).toBe(true);
  });
  it('ignores answers that belong to another type', () => {
    expect(assessDanger('stroke', { 'heart.pain': true }).red).toBe(false);
  });
});
