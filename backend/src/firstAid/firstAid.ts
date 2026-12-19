// The first-aid card Help shows while hospitals are being asked.
//
//  - chooseCard (cards.ts) picks the card from the case type, the danger
//    answers and the family's words; OFF cards are never shown.
//  - The LLMs (rewrite.ts) may only pick and shorten 2 or 3 of its Do steps.
//    Each gets 4 seconds, all of them 6; no usable answer: the card's first Do
//    steps as written. The call-999 line and the disclaimer come from the file.
//  - One answer per case and language, kept for 6 hours (500 at most); two
//    requests at once share one call. The log never holds the family's words.
import type { EmergencyType } from "../generated/prisma/client.js";
import { chooseCard, heldBandStep, loadCards, shortSources, type CardFile, type CardLang } from "./cards.js";
import { buildPrompt, checkRewrite, fallbackSteps, rewritersFromEnv, type Rewriter } from "./rewrite.js";

export interface FirstAidCard {
  id: string;
  title: string;
  /** 2 or 3 Do steps, the most urgent first (never a tight band). */
  steps: string[];
  /** The heavy-bleeding card's tight-band step, word for word, for Help to keep behind "If the bleeding doesn't stop with firm pressure". */
  ifPressureFails: string | null;
  call999: string;
  disclaimer: string;
  /** Short source names, e.g. ["IFRC", "WHO"]. */
  sources: string[];
  /** ai: an LLM picked and worded the steps (checked against the card); card: the card's first steps as written. */
  wording: "ai" | "card";
  /** The cards are a draft until a doctor and a native speaker check them. */
  reviewed: false;
}

export interface FirstAidInput {
  key: string;
  type: EmergencyType;
  danger: Record<string, unknown> | null;
  words: string | null;
}

const PER_LLM_MS = 4000;
const ALL_MS = 6000;
const KEEP_MS = 6 * 60 * 60 * 1000;
const MAX_KEPT = 500;

export class FirstAid {
  private readonly kept = new Map<string, { at: number; card: Promise<FirstAidCard> }>();

  constructor(
    private readonly opts: { cards?: () => CardFile; rewriters?: Rewriter[]; now?: () => number; perLlmMs?: number; allMs?: number } = {},
  ) {}

  private get rewriters(): Rewriter[] {
    return this.opts.rewriters ?? (this.opts.rewriters = rewritersFromEnv());
  }

  forCase(input: FirstAidInput, lang: CardLang): Promise<FirstAidCard> {
    const now = (this.opts.now ?? Date.now)();
    const key = `${input.key}|${lang}`;
    const hit = this.kept.get(key);
    if (hit && now - hit.at < KEEP_MS) return hit.card;
    const card = this.build(input, lang);
    this.kept.set(key, { at: now, card });
    if (this.kept.size > MAX_KEPT) this.kept.delete(this.kept.keys().next().value!);
    return card;
  }

  private async build(input: FirstAidInput, lang: CardLang): Promise<FirstAidCard> {
    const file = (this.opts.cards ?? loadCards)();
    const { card } = chooseCard(file, { type: input.type, danger: input.danger, words: input.words });
    const base = {
      id: card.id,
      title: card.title[lang],
      call999: card.call_999_if[lang],
      disclaimer: file.disclaimer[lang],
      sources: shortSources(card),
      ifPressureFails: heldBandStep(card, lang),
      reviewed: false as const,
    };
    const prompt = buildPrompt(card, lang, input.words);
    const all = AbortSignal.timeout(this.opts.allMs ?? ALL_MS);
    for (const llm of this.rewriters) {
      if (all.aborted) break;
      const signal = AbortSignal.any([all, AbortSignal.timeout(this.opts.perLlmMs ?? PER_LLM_MS)]);
      try {
        const reply = await raceAbort(llm.ask(prompt, signal), signal);
        const checked = checkRewrite(card, lang, reply);
        if (checked) {
          console.log(`[first-aid] ${card.id} ${lang}: ${llm.name}${checked.replaced ? `, ${checked.replaced} step(s) kept as written` : ""}`);
          // Every step put back to the card's words: the card's wording, in the LLM's order.
          return { ...base, steps: checked.steps, wording: checked.replaced === checked.steps.length ? "card" : "ai" };
        }
        console.warn(`[first-aid] ${card.id} ${lang}: ${llm.name} answer not usable`);
      } catch (err) {
        console.warn(`[first-aid] ${card.id} ${lang}: ${llm.name} failed (${err instanceof Error ? err.message : "error"})`);
      }
    }
    return { ...base, steps: fallbackSteps(card, lang), wording: "card" };
  }
}

/** Rejects when the signal ends, even if the call ignores it. */
function raceAbort<T>(p: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    if (signal.aborted) return reject(new Error("timeout"));
    const onAbort = () => reject(new Error("timeout"));
    signal.addEventListener("abort", onAbort, { once: true });
    p.then(
      (v) => {
        signal.removeEventListener("abort", onAbort);
        resolve(v);
      },
      (e) => {
        signal.removeEventListener("abort", onAbort);
        reject(e);
      },
    );
  });
}
