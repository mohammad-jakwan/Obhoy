// When the AI's guess is shown to the family. Below these, the card says
// "Not sure" and shows no type, no urgency and no warning, so an everyday
// complaint the model has never seen isn't dressed up as an emergency.
import type { Classification } from './types';

/** The suggested type must have at least this chance ... */
export const AI_SURE = 0.55;
/** ... and be at least this far ahead of the runner-up type. */
export const AI_LEAD = 0.2;

export function aiIsSure(ai: Pick<Classification, 'confidence' | 'lead'> | null | undefined): boolean {
  if (!ai) return false;
  // The keyword rules give no runner-up, so their own confidence stands in for the lead.
  return ai.confidence >= AI_SURE && (ai.lead ?? ai.confidence) >= AI_LEAD;
}

/** The urgency line shows only with a shown guess and when the AI gives that urgency at least half a chance. */
export function aiUrgencyIsSure(ai: Pick<Classification, 'confidence' | 'lead' | 'urgency_confidence'> | null | undefined): boolean {
  return aiIsSure(ai) && (ai?.urgency_confidence ?? 1) >= 0.5;
}

/** The urgency chance at which "this may be life-threatening" shows even when the type is unclear. */
export const AI_WARN = 0.8;

/** Whether to show the "may be life-threatening" note. Real red still comes only from the danger questions. */
export function aiWarns(ai: Pick<Classification, 'confidence' | 'lead' | 'urgency' | 'urgency_confidence'> | null | undefined): boolean {
  if (!ai || ai.urgency !== 'emergency') return false;
  return aiIsSure(ai) || (ai.urgency_confidence ?? 0) >= AI_WARN;
}

// Words that say nothing on their own, so they never show on the "Why:" line.
// Kept in step with the AI service's own list (ai/obhoy_ai/text.py); this copy
// also covers the keyword rules and an older AI answer.
const FILLER = new Set(
  `a an the and or but is are was were be been am of to in on at for with from by as it its this that these those
  my his her he she him we our you your they them their i me now since after before very not no yes has have had do
  does did will can could just also again all any some there here then than so too only still about into over
  help please what how why when where should
  আর ও এবং থেকে কিন্তু খুব একটু এখন আমার আমাদের তার তাঁর হয়ে করে দিয়ে সাথে নেই না হচ্ছে গেছে এর যে কি কী এই সেই
  আছে আছেন হয় হলে তবে তাই কোন কোনো জন্য পর পরে আগে ধরে এক দুই তিন উচিত কেন কিভাবে কীভাবে করা করব করবো করতে
  ar o theke kintu khub ektu ekhon amar amader tar hoye kore diye sathe nai na hocche gese er e r ki je ei shei ase
  achen hoy hole tobe tai kon kono jonno por age dhore ek dui tin uchit keno kivabe kora korbo korte`
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.normalize('NFC')),
);

/** How many words the "Why:" line shows at most. */
export const WHY_MAX = 3;

/**
 * The words for the "Why:" line under the AI card: the classifier's top reasons,
 * with filler, bare numbers, one-letter words and repeats dropped, at most three.
 * Empty when the guess isn't shown (Not sure), so the line is hidden then too.
 */
export function whyWords(ai: Pick<Classification, 'confidence' | 'lead' | 'reasons'> | null | undefined): string[] {
  if (!ai || !aiIsSure(ai)) return [];
  const out: string[] = [];
  for (const raw of ai.reasons ?? []) {
    if (typeof raw !== 'string') continue;
    const w = raw.normalize('NFC').trim().replace(/\s+/g, ' ');
    const parts = w.toLowerCase().split(' ');
    if (!w || [...w].length < 2 || /^[\d০-৯\s.,]+$/.test(w)) continue;
    if (parts.every((p) => FILLER.has(p))) continue;
    const lw = w.toLowerCase();
    if (out.some((o) => o.toLowerCase().includes(lw) || lw.includes(o.toLowerCase()))) continue;
    out.push(w);
    if (out.length === WHY_MAX) break;
  }
  return out;
}
