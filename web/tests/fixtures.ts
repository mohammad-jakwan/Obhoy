import type { Hospital } from '../src/lib/types';
import type { Equipment, Specialty, Unit } from '../src/lib/catalog';

const NOW = '2026-12-15T03:00:00+06:00';

/** A small hospital for tests; pass what it has. */
export function hospital(o: {
  id: string;
  lat?: number;
  lng?: number;
  load?: number;
  staff?: Specialty[];
  equipment?: Equipment[];
  units?: [Unit, number, number][];
  blood?: [string, number][];
}): Hospital {
  return {
    id: o.id,
    name_bn: o.id,
    name_en: o.id,
    kind: 'private',
    district_id: 'dhaka',
    address_bn: '',
    address_en: '',
    lat: o.lat ?? 23.77,
    lng: o.lng ?? 90.42,
    phone: '01000000999',
    er_load: o.load ?? 0.5,
    prices_published: true,
    updated_at: NOW,
    units: (o.units ?? []).map(([unit, total_beds, free_beds]) => ({ unit, total_beds, free_beds, updated_at: NOW })),
    staff: (o.staff ?? []).map((specialty) => ({ specialty, on_duty: true })),
    equipment: (o.equipment ?? []).map((equipment) => ({ equipment, working: true })),
    blood: (o.blood ?? []).map(([blood_group, bags]) => ({ blood_group: blood_group as Hospital['blood'][number]['blood_group'], bags })),
    prices: [],
  };
}
