// Two gentle notes on the Help page. Neither blocks anything: the tiles, typing,
// 999 and sending all stay as they are, and red still comes only from the
// danger questions.
import { aiIsSure, aiWarns } from './ai-confidence';
import type { EmergencyType } from './catalog';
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

/** "This is for medical emergencies": words with nothing about health in them, and no type chosen yet. */
export function showOffTopic({ text, ai, type, red }: NoteInput): boolean {
  const t = text.trim();
  if (t.length < 3 || red || type) return false;
  if (ai && (aiWarns(ai) || (aiIsSure(ai) && ai.suggested_type !== 'other'))) return false;
  return !soundsMedical(t);
}

/** "This doesn't sound like an emergency": the AI is sure it's an everyday complaint, not urgent. */
export function showMild({ text, ai, type, red }: NoteInput): boolean {
  const t = text.trim();
  if (t.length < 3 || red || !ai) return false;
  if (type && type !== 'other') return false;
  if (!aiIsSure(ai) || ai.suggested_type !== 'other') return false;
  if (ai.urgency !== 'routine' && ai.urgency !== 'general') return false;
  if (rulesUrgency(t) === 'emergency') return false;
  return soundsMedical(t);
}
