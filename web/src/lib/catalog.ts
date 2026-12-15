// Everything Obhoy knows about emergency types: the danger-sign questions,
// what a hospital needs to treat each type, and the first-aid tip.
// The words people see live in messages/bn.json and messages/en.json.

export const EMERGENCY_TYPES = ['maternal', 'injury', 'child', 'heart', 'stroke', 'burns', 'dengue', 'other'] as const;
export type EmergencyType = (typeof EMERGENCY_TYPES)[number];

export const URGENCIES = ['emergency', 'urgent', 'routine', 'general'] as const;
export type Urgency = (typeof URGENCIES)[number];

export const UNITS = ['emergency', 'icu', 'hdu', 'ccu', 'picu', 'nicu', 'maternity', 'burn', 'dengue'] as const;
export type Unit = (typeof UNITS)[number];

export const SPECIALTIES = [
  'obstetrician',
  'anaesthetist',
  'surgeon',
  'paediatrician',
  'cardiologist',
  'neurologist',
  'burn_surgeon',
  'medicine',
  'emergency_physician',
] as const;
export type Specialty = (typeof SPECIALTIES)[number];

export const EQUIPMENT = ['operating_theatre', 'xray', 'ct_scan', 'blood_bank'] as const;
export type Equipment = (typeof EQUIPMENT)[number];

export const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'] as const;
export type BloodGroup = (typeof BLOOD_GROUPS)[number];
export type BloodAnswer = BloodGroup | 'unknown';

/** Red-cell donors each patient group can receive from. Unknown is treated as O−. */
export const DONORS: Record<BloodAnswer, BloodGroup[]> = {
  'O-': ['O-'],
  'O+': ['O+', 'O-'],
  'A-': ['A-', 'O-'],
  'A+': ['A+', 'A-', 'O+', 'O-'],
  'B-': ['B-', 'O-'],
  'B+': ['B+', 'B-', 'O+', 'O-'],
  'AB-': ['AB-', 'A-', 'B-', 'O-'],
  'AB+': ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'],
  unknown: ['O-'],
};

export interface Requirement {
  specialists: Specialty[];
  equipment: Equipment[];
  /** A free bed is needed in at least one of these; the first is preferred. */
  units: Unit[];
}

/** The medical check, as agreed in the v2 brief. */
export const REQUIREMENTS: Record<EmergencyType, Requirement> = {
  maternal: { specialists: ['obstetrician', 'anaesthetist'], equipment: ['operating_theatre'], units: ['maternity', 'emergency'] },
  injury: { specialists: ['surgeon', 'anaesthetist'], equipment: ['operating_theatre', 'xray'], units: ['emergency', 'icu'] },
  child: { specialists: ['paediatrician'], equipment: [], units: ['picu', 'nicu', 'emergency'] },
  heart: { specialists: ['cardiologist'], equipment: [], units: ['ccu', 'icu', 'emergency'] },
  stroke: { specialists: ['neurologist'], equipment: ['ct_scan'], units: ['icu', 'hdu', 'emergency'] },
  burns: { specialists: ['burn_surgeon'], equipment: [], units: ['burn', 'icu'] },
  dengue: { specialists: ['medicine'], equipment: [], units: ['dengue', 'hdu', 'emergency'] },
  other: { specialists: ['emergency_physician'], equipment: [], units: ['emergency'] },
};

export interface DangerQuestion {
  id: string;
  /** A "yes" means the patient is bleeding: Obhoy then asks the blood group. */
  bleeding?: boolean;
}

/**
 * Danger-sign questions per type. DRAFTS awaiting doctor review: drafted with
 * AI help from the WHO/ICRC/MSF Interagency Integrated Triage Tool, WHO child
 * danger signs, BE-FAST and WHO dengue warning signs. Any "yes" makes the case red.
 */
export const DANGER_QUESTIONS: Record<EmergencyType, DangerQuestion[]> = {
  maternal: [{ id: 'maternal.bleeding', bleeding: true }, { id: 'maternal.faint' }, { id: 'maternal.fits' }],
  injury: [{ id: 'injury.bleeding', bleeding: true }, { id: 'injury.unconscious' }, { id: 'injury.breathing' }, { id: 'injury.spine' }],
  child: [{ id: 'child.breathing' }, { id: 'child.sleepy' }, { id: 'child.drink' }, { id: 'child.cold' }],
  heart: [{ id: 'heart.pain' }, { id: 'heart.spread' }, { id: 'heart.breath' }],
  stroke: [{ id: 'stroke.face' }, { id: 'stroke.arm' }, { id: 'stroke.speech' }, { id: 'stroke.balance' }],
  burns: [{ id: 'burns.place' }, { id: 'burns.size' }, { id: 'burns.airway' }, { id: 'burns.electric' }],
  dengue: [{ id: 'dengue.belly' }, { id: 'dengue.bleeding', bleeding: true }, { id: 'dengue.shock' }, { id: 'dengue.urine' }],
  other: [{ id: 'other.unconscious' }, { id: 'other.bleeding', bleeding: true }, { id: 'other.severe' }],
};

/** Shown on screen next to the questions until the team's doctors sign them off. */
export const DANGER_SIGNS_REVIEWED = false;

export const ALL_DANGER_IDS = new Set(Object.values(DANGER_QUESTIONS).flat().map((q) => q.id));

export function isEmergencyType(x: unknown): x is EmergencyType {
  return typeof x === 'string' && (EMERGENCY_TYPES as readonly string[]).includes(x);
}
export function isUrgency(x: unknown): x is Urgency {
  return typeof x === 'string' && (URGENCIES as readonly string[]).includes(x);
}
export function isBloodAnswer(x: unknown): x is BloodAnswer {
  return x === 'unknown' || (typeof x === 'string' && (BLOOD_GROUPS as readonly string[]).includes(x));
}

/** Red if any danger sign is "yes"; bleeding if any bleeding question is "yes". */
export function assessDanger(type: EmergencyType, answers: Record<string, boolean>) {
  const qs = DANGER_QUESTIONS[type];
  const yes = qs.filter((q) => answers[q.id] === true);
  return { red: yes.length > 0, bleeding: yes.some((q) => q.bleeding), yes: yes.map((q) => q.id) };
}

// Round and timer rules (the database applies the same numbers).
export const ROUND_SIZE = 3;
export const MAX_ROUNDS = 3;
export const MAX_KM = 40;
export const HOLD_MINUTES = 30;
export const AMBULANCE_EXTRA_BUSY_MINUTES = 45;
export const AI_TIMEOUT_MS = 2000;
