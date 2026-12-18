// When Help may say "This may not be an emergency" before asking hospitals.
//
// Only for a case that is calm by every measure: the level is Stable (green),
// no danger answer was yes and no danger word was found (even one the family
// then said "No" to), and an AI that reads language (not the word model)
// read the words and was sure it is routine or a question. An unsure AI,
// every AI failing, an AI still reading, the rate limit, or a level a nurse
// changed never shows it, nor does a case with a danger question unanswered.
// The family can always go on to a hospital.
import type { Level } from "./catalog.js";

/** The LLMs; the word model alone is not "confident" enough for this. */
const READERS = new Set(["openrouter", "gemini", "groq", "cerebras"]);

export interface CalmInput {
  level: Level;
  red: boolean;
  /** Danger questions answered yes. */
  yes: string[];
  /** Danger questions not answered yet: calm only once every one is "No". */
  unanswered: string[];
  /** Danger words found in the words, counted or not. */
  dangerWords: unknown[];
  ai: { source: string; modelUrgency: string } | null;
  aiPending?: boolean;
  aiLimited?: boolean;
  /** A nurse set the level: theirs stands, Help never second-guesses it. */
  deskChanged?: boolean;
}

export function isCalm(c: CalmInput): boolean {
  if (c.deskChanged || c.aiPending || c.aiLimited) return false;
  if (c.level !== "green" || c.red || c.yes.length > 0 || c.unanswered.length > 0 || c.dangerWords.length > 0) return false;
  if (!c.ai || !READERS.has(c.ai.source)) return false;
  return c.ai.modelUrgency === "routine" || c.ai.modelUrgency === "general";
}

/** Shastho Batayon, the government's free doctor-advice line. */
export const HELPLINE = "16263";
