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
