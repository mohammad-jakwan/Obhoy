// The notes under the typing box on the Help page. None of them blocks
// anything: the tiles, typing, 999 and sending all stay as they are, and red
// still comes only from the danger questions.
import { aiIsSure, aiWarns } from './ai-confidence';
import type { EmergencyType } from './catalog';
import { findDangerWords, hasDangerWords } from './danger-words';
import { rulesUrgency, soundsMedical } from './rules-classifier';
import type { Classification } from './types';

export interface NoteInput {
  text: string;
  ai: Classification | null;
  /** the type the family has tapped or accepted, if any */
  type: EmergencyType | null;
  /** a danger answer made the report red */
  red: boolean;
}

/**
 * The safety net: danger words in the family's words (unconscious, not
 * breathing, fits, heavy bleeding, ...) always bring the life-threatening
 * warning, whatever the AI guesses or whether it answers at all. Returns the
 * words as written, for the warning to quote; empty when there are none or a
 * danger answer has already made the report red (the red box says more).
 */
export function dangerWordsToWarn({ text, red }: Pick<NoteInput, 'text' | 'red'>): string[] {
  if (red || text.trim().length < 3) return [];
  return findDangerWords(text).map((h) => h.words);
}

/** "This is for medical emergencies": words with nothing about health in them, and no type chosen yet. */
export function showOffTopic({ text, ai, type, red }: NoteInput): boolean {
  const t = text.trim();
  if (t.length < 3 || red || type) return false;
  if (hasDangerWords(t)) return false;
  if (ai && (aiWarns(ai) || (aiIsSure(ai) && ai.suggested_type !== 'other'))) return false;
  return !soundsMedical(t);
}

/** "This doesn't sound like an emergency": the AI is sure it's an everyday complaint, not urgent. */
export function showMild({ text, ai, type, red }: NoteInput): boolean {
  const t = text.trim();
  if (t.length < 3 || red || !ai) return false;
  if (hasDangerWords(t)) return false;
  if (type && type !== 'other') return false;
  if (!aiIsSure(ai) || ai.suggested_type !== 'other') return false;
  if (ai.urgency !== 'routine' && ai.urgency !== 'general') return false;
  if (rulesUrgency(t) === 'emergency') return false;
  return soundsMedical(t);
}
