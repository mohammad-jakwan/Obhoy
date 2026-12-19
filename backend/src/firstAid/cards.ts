// First-aid cards (data/first-aid/cards.json, a DRAFT awaiting a doctor's and a
// native speaker's check) and the choice of one card for a case.
//
//  - The family's words pick the card: each card's match phrases (English,
//    Banglish, Bangla). The case type and the danger answers help when the
//    words say little; with nothing to go on, the type's card or the general one.
//  - OFF cards (chest pain, snakebite, pesticide poisoning, suicidal thoughts)
//    stay off until a doctor checks them. If the words point at one of them at
//    all, or the case type is one of them, the answer is the general card,
//    never the next-best card: so a snakebite never gets the heavy-bleeding
//    card and its tight-band (tourniquet) step.
import { readFileSync } from "node:fs";
import type { EmergencyType } from "../generated/prisma/client.js";

export type CardLang = "en" | "bn";
type Both = { en: string; bn: string };
type BothList = { en: string[]; bn: string[] };

export interface Card {
  id: string;
  tier: "core" | "extra" | "general";
  title: Both;
  match: { en: string[]; banglish: string[]; bn: string[] };
  call_999_if: Both;
  do: BothList;
  dont: BothList;
  sources: { name: string; url: string }[];
  flags: string[];
}

export interface CardFile {
  version: string;
  disclaimer: Both;
  llm_rule: string;
  cards: Card[];
}

/** Switched off until a doctor checks them (chest-pain also holds an aspirin line). */
export const OFF_CARDS: ReadonlySet<string> = new Set(["chest-pain", "snakebite", "pesticide-poisoning", "suicidal-thoughts"]);
export const GENERAL_CARD = "general";

/**
 * Words that point at an OFF card beyond the card's own phrases ("snake bit
 * him" is not "snake bite"). Any of them sends the case to the general card.
 */
const OFF_EXTRA: { latin: string[]; bn: string[] } = {
  // Not "shape": it is an English word; the card's own "shape kateche" covers it.
  latin: ["snake", "snakes", "shap", "shaap", "saap", "viper", "pesticide", "insecticide", "kitnashok", "suicide", "suicidal", "kill myself", "kill herself", "kill himself", "atmohotta", "chest pain"],
  bn: ["সাপ", "কীটনাশক", "আত্মহত্যা", "বুকে ব্যথা", "বুকে ব্যাথা"],
};

/** The type's own card when the words say nothing (OFF ones lead to the general card). */
const TYPE_CARD: Record<EmergencyType, string> = {
  maternal: "pregnancy-bleeding",
  injury: GENERAL_CARD,
  child: GENERAL_CARD,
  heart: "chest-pain",
  stroke: "stroke",
  burns: "burn",
  dengue: "dengue-warning",
  snakebite: "snakebite",
  poisoning: "poisoning",
  breathing: "breathing-difficulty",
  fever: "high-fever",
  vomiting: "diarrhoea-dehydration",
  other: GENERAL_CARD,
};

/** A "yes" to these danger questions points at a card. */
const ANSWER_CARD: Record<string, string> = {
  "maternal.bleeding": "pregnancy-bleeding",
  "injury.bleeding": "severe-bleeding",
  "other.bleeding": "severe-bleeding",
  "injury.spine": "road-accident-spine",
  "injury.unconscious": "unconscious-breathing",
  "other.unconscious": "unconscious-breathing",
  "burns.electric": "electric-shock",
  "breathing.inhaler": "asthma",
  "fever.fits": "seizure",
  "poisoning.pesticide": "pesticide-poisoning",
  "child.breathing": "breathing-difficulty",
  "child.cold": "hypothermia",
};
const ANSWER_SCORE = 50;
const TYPE_SCORE = 10;

/** Lower case, Latin letters and digits only, one space between words, a space at each end. */
function latinText(s: string): string {
  return ` ${s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, " ").trim()} `;
}
const hasLatin = (text: string, phrase: string) => {
  const p = latinText(phrase);
  return p.trim() !== "" && text.includes(p);
};
const hasBangla = (text: string, phrase: string) => {
  const p = phrase.normalize("NFC").trim();
  return p !== "" && text.includes(p);
};

/** How strongly the words point at the card: the length of the phrases found (longer is surer). */
export function wordScore(card: Card, words: string): number {
  const latin = latinText(words);
  const bangla = words.normalize("NFC");
  let score = 0;
  for (const p of [...card.match.en, ...card.match.banglish]) if (hasLatin(latin, p)) score += latinText(p).trim().length;
  for (const p of card.match.bn) if (hasBangla(bangla, p)) score += p.normalize("NFC").trim().length;
  return score;
}

function wordsPointAtOff(cards: Card[], words: string): boolean {
  if (!words.trim()) return false;
  if (cards.some((c) => OFF_CARDS.has(c.id) && wordScore(c, words) > 0)) return true;
  const latin = latinText(words);
  const bangla = words.normalize("NFC");
  return OFF_EXTRA.latin.some((p) => hasLatin(latin, p)) || OFF_EXTRA.bn.some((p) => hasBangla(bangla, p));
}

export interface CardChoice {
  card: Card;
  /** words, answer, type, or general (nothing matched, or an OFF card was pointed at). */
  by: "words" | "answer" | "type" | "general";
  /** The OFF card that was pointed at, if that is why it is the general card. */
  off: string | null;
}

/** Picks the case's card. Never returns an OFF card. */
export function chooseCard(file: CardFile, input: { type: EmergencyType; danger?: Record<string, unknown> | null; words?: string | null }): CardChoice {
  const byId = new Map(file.cards.map((c) => [c.id, c]));
  const general = byId.get(GENERAL_CARD);
  if (!general) throw new Error("cards.json has no general card");
  const words = (input.words ?? "").slice(0, 2000);
  const typeCard = TYPE_CARD[input.type];

  if (OFF_CARDS.has(typeCard)) return { card: general, by: "general", off: typeCard };
  if (wordsPointAtOff(file.cards, words)) return { card: general, by: "general", off: "words" };

  const yes = Object.entries(input.danger ?? {}).filter(([, v]) => v === true).map(([k]) => ANSWER_CARD[k]).filter((id): id is string => !!id);
  if (yes.some((id) => OFF_CARDS.has(id))) return { card: general, by: "general", off: yes.find((id) => OFF_CARDS.has(id)) ?? null };

  let best: { card: Card; score: number; by: CardChoice["by"] } | null = null;
  for (const card of file.cards) {
    if (OFF_CARDS.has(card.id) || card.id === GENERAL_CARD) continue;
    const w = wordScore(card, words);
    const a = yes.filter((id) => id === card.id).length * ANSWER_SCORE;
    const t = card.id === typeCard ? TYPE_SCORE : 0;
    const score = w + a + t;
    if (score <= 0) continue;
    const by: CardChoice["by"] = w >= a && w > 0 ? "words" : a > 0 ? "answer" : "type";
    if (!best || score > best.score) best = { card, score, by };
  }
  return best ? { card: best.card, by: best.by, off: null } : { card: general, by: "general", off: null };
}

/** A tight band (tourniquet): never one of the steps shown, only behind "if pressure doesn't stop it". */
export const TIGHT_BAND_RE = /tourniquet|tight band|বাঁধন/i;
/** Cards whose shown steps are the pressure steps only (the English step says "press"). */
const PRESSURE_ONLY: ReadonlySet<string> = new Set(["severe-bleeding"]);

const isBand = (card: Card, i: number) => TIGHT_BAND_RE.test(card.do.en[i] ?? "") || TIGHT_BAND_RE.test(card.do.bn[i] ?? "");

/**
 * The Do steps that may be shown (0-based, in card order): never a tight-band
 * step; on the heavy-bleeding card, the pressure steps only.
 */
export function shownStepIndexes(card: Card): number[] {
  return card.do.en
    .map((_, i) => i)
    .filter((i) => !isBand(card, i) && (!PRESSURE_ONLY.has(card.id) || /\bpress/i.test(card.do.en[i]!)));
}

/**
 * The tight-band step, word for word, kept behind "If the bleeding doesn't
 * stop with firm pressure" (only when the card says the band is for bleeding
 * that pressure cannot stop). null when the card has none.
 */
export function heldBandStep(card: Card, lang: CardLang): string | null {
  const i = card.do.en.findIndex((_, j) => isBand(card, j));
  if (i < 0) return null;
  if (!/pressure (cannot|can't|does not|doesn't) stop|not stop with (firm )?pressure/i.test(card.do.en[i]!)) return null;
  return card.do[lang][i] ?? null;
}

/** "IFRC International First Aid, Resuscitation ..." → "IFRC". */
const SOURCE_SHORT: [RegExp, string][] = [
  [/^IFRC/i, "IFRC"],
  [/^WHO/i, "WHO"],
  [/^US EPA/i, "US EPA"],
  [/^British Red Cross/i, "British Red Cross"],
  [/^Better Health Channel/i, "Better Health Channel"],
  [/^National Institute of Mental Health/i, "NIMH Bangladesh"],
];
export function shortSources(card: Card): string[] {
  const out: string[] = [];
  for (const s of card.sources) {
    const hit = SOURCE_SHORT.find(([re]) => re.test(s.name.trim()));
    if (hit && !out.includes(hit[1])) out.push(hit[1]);
  }
  return out;
}

/** Throws on a file the code cannot use: no general card, an OFF card missing, or a card without Do steps in both languages. */
export function checkCardFile(file: CardFile): CardFile {
  if (!Array.isArray(file.cards) || !file.disclaimer?.en || !file.disclaimer?.bn) throw new Error("cards.json: no cards or no disclaimer");
  const ids = new Set<string>();
  for (const c of file.cards) {
    if (ids.has(c.id)) throw new Error(`cards.json: ${c.id} twice`);
    ids.add(c.id);
    if (!c.do?.en?.length || c.do.en.length !== c.do.bn?.length) throw new Error(`cards.json: ${c.id} needs the same Do steps in en and bn`);
    if (!c.call_999_if?.en || !c.call_999_if?.bn || !c.title?.en || !c.title?.bn) throw new Error(`cards.json: ${c.id} needs a title and a call-999 line in en and bn`);
  }
  if (!ids.has(GENERAL_CARD)) throw new Error("cards.json has no general card");
  return file;
}

let loaded: CardFile | null = null;
/** data/first-aid/cards.json, read once (the same path from src/ and dist/). */
export function loadCards(): CardFile {
  if (!loaded) {
    const url = new URL("../../data/first-aid/cards.json", import.meta.url);
    loaded = checkCardFile(JSON.parse(readFileSync(url, "utf8")) as CardFile);
  }
  return loaded;
}
