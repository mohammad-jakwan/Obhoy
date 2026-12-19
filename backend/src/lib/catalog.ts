// What Obhoy knows about each emergency type: the danger questions, what a
// hospital needs to treat it, and the round and timer rules.
// Ported from v2 (web/src/lib/catalog.ts) plus snakebite and poisoning.
import type { BloodAnswer, BloodGroup, EmergencyType, EquipmentKind, Specialty, Unit } from "../generated/prisma/client.js";
import { findDangerWords, type DangerHit } from "./dangerWords.js";

export const EMERGENCY_TYPES = [
  "maternal", "injury", "child", "heart", "stroke", "burns", "dengue", "snakebite", "poisoning", "breathing", "fever", "vomiting", "other",
] as const satisfies readonly EmergencyType[];

// ---------------------------------------------------------------- danger questions

export interface DangerQuestion {
  id: string;
  /** A "yes" means the patient is bleeding: Obhoy then asks the blood group. */
  bleeding?: boolean;
  /** A "yes" means a ventilator is needed (neurotoxic snakebite, pesticide poisoning). */
  ventilator?: boolean;
  /** A "yes" means atropine is needed (organophosphate pesticide signs). */
  atropine?: boolean;
}

/**
 * DRAFTS awaiting doctor review: drafted with AI help from the WHO/ICRC/MSF
 * Interagency Integrated Triage Tool, WHO child danger signs, BE-FAST and WHO
 * dengue warning signs. Any "yes" makes the case red. Wording lives in the
 * frontend texts under danger.<id>.
 */
export const DANGER_QUESTIONS: Record<EmergencyType, DangerQuestion[]> = {
  maternal: [{ id: "maternal.bleeding", bleeding: true }, { id: "maternal.faint" }, { id: "maternal.fits" }],
  injury: [{ id: "injury.bleeding", bleeding: true }, { id: "injury.unconscious" }, { id: "injury.breathing" }, { id: "injury.spine" }],
  child: [{ id: "child.breathing" }, { id: "child.sleepy" }, { id: "child.drink" }, { id: "child.cold" }],
  heart: [{ id: "heart.pain" }, { id: "heart.spread" }, { id: "heart.breath" }],
  stroke: [{ id: "stroke.face" }, { id: "stroke.arm" }, { id: "stroke.speech" }, { id: "stroke.balance" }],
  burns: [{ id: "burns.place" }, { id: "burns.size" }, { id: "burns.airway" }, { id: "burns.electric" }],
  dengue: [{ id: "dengue.belly" }, { id: "dengue.bleeding", bleeding: true }, { id: "dengue.shock" }, { id: "dengue.urine" }],
  // NEW, draft: swelling spreading up the limb; drooping eyelids, double vision or
  // trouble swallowing; bleeding from gums or the bite; trouble breathing; sleepy or confused.
  snakebite: [
    { id: "snakebite.swelling" },
    { id: "snakebite.eyes", ventilator: true },
    { id: "snakebite.bleeding", bleeding: true },
    { id: "snakebite.breathing", ventilator: true },
    { id: "snakebite.sleepy" },
  ],
  // NEW, draft: unconscious or very sleepy; trouble breathing; fits; heavy sweating,
  // drooling or tiny pupils (pesticide signs); swallowed kerosene, acid or a cleaning liquid.
  poisoning: [
    { id: "poisoning.unconscious" },
    { id: "poisoning.breathing", ventilator: true },
    { id: "poisoning.fits" },
    { id: "poisoning.pesticide", ventilator: true, atropine: true },
    { id: "poisoning.corrosive" },
  ],
  // NEW, draft (WHO triage danger signs): can't finish a sentence; blue or grey
  // lips; fast or noisy breathing or chest pulling in; inhaler not helping.
  breathing: [{ id: "breathing.speak" }, { id: "breathing.blue" }, { id: "breathing.chest" }, { id: "breathing.inhaler" }],
  // NEW, draft: stiff neck or a rash that doesn't fade; very sleepy or confused; fits; can't drink or no urine.
  fever: [{ id: "fever.neck" }, { id: "fever.sleepy" }, { id: "fever.fits" }, { id: "fever.drink" }],
  // NEW, draft: can't keep water down; very weak or dizzy; signs of dehydration; blood in vomit or stool.
  vomiting: [{ id: "vomiting.water" }, { id: "vomiting.weak" }, { id: "vomiting.dry" }, { id: "vomiting.blood", bleeding: true }],
  other: [{ id: "other.unconscious" }, { id: "other.bleeding", bleeding: true }, { id: "other.severe" }],
};

/** Shown next to the questions until the team's doctors sign them off. */
export const DANGER_SIGNS_REVIEWED = false;

export type Level = "red" | "amber" | "green";

/**
 * Types where time matters even with no danger sign yet (DRAFT, needs doctor
 * review): a heart attack or stroke can get worse in minutes, snakebite
 * and poisoning need hospital care before signs show, and breathing trouble
 * can get worse quickly.
 */
export const TIME_CRITICAL: ReadonlySet<EmergencyType> = new Set(["heart", "stroke", "snakebite", "poisoning", "breathing"]);

/**
 * The family's answer to the one "right now" question Help asks when their
 * words hold a danger word ("Is the patient unconscious right now?"). Kept
 * with the danger answers; false means the words no longer force red.
 */
export const DANGER_NOW = "words.now";

export interface DangerAssessment {
  level: Level;
  red: boolean;
  bleeding: boolean;
  needsVentilator: boolean;
  needsAtropine: boolean;
  /** Danger questions answered yes. */
  yes: string[];
  /** Danger questions the family did not answer. */
  unanswered: string[];
  /** Danger words found in the family's own text (the safety net). */
  dangerWords: DangerHit[];
  /** Danger words were found, but the family said "No" to the right-now question, so they don't count. */
  wordsDenied: boolean;
  /** The danger whose right-now question Help asks (the first danger word's group), or null. */
  nowQuestion: string | null;
}

/**
 * red   = any danger answer is yes (the handover's rule; shows call 999), or the
 *         family's own text holds a danger word (src/lib/dangerWords.ts) and
 *         they did not answer "No" to the right-now question (DANGER_NOW).
 * amber = no yes, but a question was left unanswered or the type is time-critical.
 * green = every question answered no, and the type is not time-critical.
 * DRAFT, needs doctor review: the amber/green rule above is ours, not a doctor's.
 * The AI never decides the level.
 */
export function assessDanger(type: EmergencyType, answers: Record<string, boolean | null | undefined>, freeText?: string): DangerAssessment {
  const qs = DANGER_QUESTIONS[type];
  const yesQs = qs.filter((q) => answers[q.id] === true);
  const unanswered = qs.filter((q) => typeof answers[q.id] !== "boolean").map((q) => q.id);
  const dangerWords = freeText ? findDangerWords(freeText) : [];
  const wordsDenied = dangerWords.length > 0 && answers[DANGER_NOW] === false;
  const wordsCount = dangerWords.length > 0 && !wordsDenied;
  const red = yesQs.length > 0 || wordsCount;
  const level: Level = red ? "red" : unanswered.length > 0 || TIME_CRITICAL.has(type) ? "amber" : "green";
  return {
    level,
    red,
    // A bleeding danger word counts like a "yes" to the bleeding question.
    bleeding: yesQs.some((q) => q.bleeding) || (wordsCount && dangerWords.some((w) => w.bleeding)),
    needsVentilator: yesQs.some((q) => q.ventilator),
    needsAtropine: yesQs.some((q) => q.atropine),
    yes: yesQs.map((q) => q.id),
    unanswered,
    dangerWords,
    wordsDenied,
    nowQuestion: dangerWords[0]?.group ?? null,
  };
}

/** What the case keeps of the AI's reading (src/ai/classify.ts). */
export interface AiReading {
  type: EmergencyType | null;
  /** What the model itself said, before the danger-word safety net. */
  modelUrgency: string;
  source: string;
  raisedBySafetyNet?: boolean;
}

/**
 * The AI can raise the level, never lower it, and never to red: an AI reading
 * of "emergency" or "urgent" turns green into amber. Red still comes only from
 * the danger answers and the danger words.
 *
 * Green also becomes amber (Serious, never lower) when the AI was unsure:
 * the family wrote words but no AI could read them (every provider failed,
 * or the answer isn't in yet), or it answered "not sure". A sure routine
 * reading of type "other" stays green. If every LLM fails, the word model's
 * reading is used like any other; with no reading at all the case is amber,
 * never a blanket red.
 */
export function raiseForAi(level: Level, ai: AiReading | null | undefined, ctx: { type: EmergencyType; hadText: boolean }): Level {
  if (level !== "green") return level;
  const u = ai?.modelUrgency;
  if (u === "emergency" || u === "urgent") return "amber";
  if (ctx.hadText && (!ai || ai.source === "none" || u === "unsure")) return "amber";
  return level;
}

export type CheckReason = "unsure" | "other" | "clash";

/**
 * Why a desk should look twice ("Check" tag; these sort first within their
 * level): the AI was unsure or never read the words, it chose "other", or a
 * danger word made the case red while the AI read it as routine or a question.
 */
export function checkReasons(c: { type: EmergencyType; freeText: string | null; danger: Record<string, unknown>; ai: AiReading | null }): CheckReason[] {
  const out: CheckReason[] = [];
  const text = c.freeText?.trim() ?? "";
  if (text && (!c.ai || c.ai.source === "none" || c.ai.modelUrgency === "unsure")) out.push("unsure");
  if (c.type === "other" || c.ai?.type === "other") out.push("other");
  if (text && c.ai && (c.ai.modelUrgency === "routine" || c.ai.modelUrgency === "general")) {
    const words = findDangerWords(text);
    if (words.length > 0 && c.danger[DANGER_NOW] !== false) out.push("clash");
  }
  return out;
}

// ---------------------------------------------------------------- what a hospital needs

export interface Requirement {
  specialists: Specialty[];
  equipment: EquipmentKind[];
  /** A free bed is needed in at least one of these; the first is preferred. */
  units: Unit[];
  /** Needs anti-snake venom in stock. */
  antivenom?: boolean;
}

/** The medical check, from the v2 brief plus the handover's section 5. */
export const REQUIREMENTS: Record<EmergencyType, Requirement> = {
  maternal: { specialists: ["obstetrician", "anaesthetist"], equipment: ["operating_theatre"], units: ["maternity", "emergency"] },
  injury: { specialists: ["surgeon", "anaesthetist"], equipment: ["operating_theatre", "xray"], units: ["emergency", "icu"] },
  child: { specialists: ["paediatrician"], equipment: [], units: ["picu", "nicu", "emergency"] },
  heart: { specialists: ["cardiologist"], equipment: ["ecg"], units: ["ccu", "icu", "emergency"] },
  stroke: { specialists: ["neurologist"], equipment: ["ct_scan"], units: ["icu", "hdu", "emergency"] },
  burns: { specialists: ["burn_surgeon"], equipment: [], units: ["burn", "icu"] },
  dengue: { specialists: ["medicine"], equipment: [], units: ["dengue", "hdu", "emergency"] },
  snakebite: { specialists: [], equipment: [], units: ["icu", "hdu"], antivenom: true },
  poisoning: { specialists: ["emergency_physician"], equipment: [], units: ["icu"] },
  breathing: { specialists: ["medicine"], equipment: [], units: ["emergency", "hdu", "icu"] },
  fever: { specialists: ["medicine"], equipment: [], units: ["emergency", "hdu"] },
  vomiting: { specialists: ["medicine"], equipment: [], units: ["emergency", "hdu"] },
  other: { specialists: ["emergency_physician"], equipment: [], units: ["emergency"] },
};

// ---------------------------------------------------------------- blood

export const BLOOD_LABEL: Record<BloodAnswer, string> = {
  A_POS: "A+", A_NEG: "A-", B_POS: "B+", B_NEG: "B-", AB_POS: "AB+", AB_NEG: "AB-", O_POS: "O+", O_NEG: "O-", unknown: "unknown",
};
export const BLOOD_FROM_LABEL = Object.fromEntries(Object.entries(BLOOD_LABEL).map(([k, v]) => [v, k])) as Record<string, BloodAnswer>;

/** Red-cell donors each patient group can receive from. Unknown is treated as O-. */
export const DONORS: Record<BloodAnswer, BloodGroup[]> = {
  O_NEG: ["O_NEG"],
  O_POS: ["O_POS", "O_NEG"],
  A_NEG: ["A_NEG", "O_NEG"],
  A_POS: ["A_POS", "A_NEG", "O_POS", "O_NEG"],
  B_NEG: ["B_NEG", "O_NEG"],
  B_POS: ["B_POS", "B_NEG", "O_POS", "O_NEG"],
  AB_NEG: ["AB_NEG", "A_NEG", "B_NEG", "O_NEG"],
  AB_POS: ["A_POS", "A_NEG", "B_POS", "B_NEG", "AB_POS", "AB_NEG", "O_POS", "O_NEG"],
  unknown: ["O_NEG"],
};

export type StockLabel = "None" | "Limited" | "Available";

/** How a bag count reads on screen: 0 = None, 1 to 3 = Limited, 4 or more = Available. */
export function stockLabel(bags: number): StockLabel {
  if (bags <= 0) return "None";
  if (bags <= 3) return "Limited";
  return "Available";
}

// ---------------------------------------------------------------- rounds and timers

export const ROUND_SIZE = 3;
export const MAX_ROUNDS = 3;
export const MAX_KM = 40;
export const ROUND_SECONDS = 180;
export const DEMO_ROUND_SECONDS = 20;
export const HOLD_MINUTES = 30;
