// The LLM's only job on a first-aid card: pick 2 or 3 of the card's own Do
// steps, the most urgent first for what the family said, and say them simply
// in the family's language (cards.json llm_rule: "Use only what is on the
// matched card"). The call-999 line and the disclaimer never go through it.
//
// Its answer is checked before anyone sees it:
//  - 2 or 3 steps, each naming one of the card's steps, none twice;
//  - each step short, in the right script, its words mostly from that card
//    step and the rest of the card;
//  - no number, medicine, band or home remedy that is not on the card (so the
//    heavy-bleeding card's tourniquet can never turn up on another card);
// A step whose words fail is shown as the card writes it; an answer that fails
// as a whole (or no answer) means the card's first Do steps as written.
import { DEFAULT_CEREBRAS_MODELS, DEFAULT_GROQ_MODELS, modelList, postJson, ProviderError, type AiEnv, type Fetch } from "../ai/providers.js";
import { shownStepIndexes, type Card, type CardLang } from "./cards.js";

export interface Prompt {
  system: string;
  user: string;
}
/** One LLM: gives back the reply's text. */
export interface Rewriter {
  name: string;
  ask(prompt: Prompt, signal: AbortSignal): Promise<string>;
}

export const MIN_STEPS = 2;
export const MAX_STEPS = 3;
const MAX_STEP_CHARS = { en: 200, bn: 260 } as const;

/** The card's first steps that may be shown, exactly as written: what is shown when the LLM fails. */
export function fallbackSteps(card: Card, lang: CardLang): string[] {
  return shownStepIndexes(card).slice(0, MAX_STEPS).map((i) => card.do[lang][i]!);
}

/** The text a rewrite may draw on: the steps that may be shown, and the Don'ts. */
const allowedText = (card: Card, lang: CardLang) => [...shownStepIndexes(card).map((i) => card.do[lang][i]!), ...card.dont[lang]].join(" ");

export function buildPrompt(card: Card, lang: CardLang, words: string | null | undefined): Prompt {
  const language = lang === "bn" ? "Bangla (Bengali script)" : "simple English";
  // Only the steps that may be shown, with their numbers on the card (never a tight band).
  const steps = shownStepIndexes(card).map((i) => `${i + 1}. ${card.do[lang][i]}`).join("\n");
  const system = `You help a family in Bangladesh while they wait for a hospital to answer. You get ONE first-aid card.
Use only what is on the card. Pick the 2 or 3 Do steps that matter most right now for what the family said, the most urgent first.
You may shorten a step or make it simpler, in ${language}. Never add advice, a medicine, a number, a dose or an action that the step does not say.
Reply with ONE JSON object and nothing else: {"steps": [{"n": <the step's number on the card>, "text": "<the step>"}]}`;
  const said = (words ?? "").trim().slice(0, 300);
  const user = `Card: ${card.title.en}\nDo steps:\n${steps}\n\nWhat the family said: ${said ? JSON.stringify(said) : "(nothing, only the type)"}`;
  return { system, user };
}

const BN_DIGITS = "০১২৩৪৫৬৭৮৯";
const asciiDigits = (s: string) => s.replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d)));
const STOP_EN = new Set(["the", "and", "for", "you", "your", "them", "they", "their", "with", "are", "not", "but", "this", "that", "its", "has", "have", "can", "will", "into", "from", "then", "him", "her", "his", "she", "who", "was"]);

function tokens(s: string, lang: CardLang): string[] {
  const t = asciiDigits(s.normalize("NFC").toLowerCase());
  if (lang === "en") return t.split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !STOP_EN.has(w));
  return t.split(/[\s,.;:!?।()"'“”‘’\-–—/]+/).filter((w) => w.length >= 2);
}
const numbers = (s: string) => asciiDigits(s).match(/\d+/g) ?? [];

/** Things a model must never bring in unless the card itself says them. */
const RISKY = {
  en: ["tourniquet", "tie", "tight", "band", "bandage", "aspirin", "paracetamol", "ibuprofen", "medicine", "tablet", "injection", "ice", "milk", "vomit", "salt", "oil", "butter", "toothpaste", "honey", "suck", "cut", "alcohol", "kerosene", "lime", "chilli"],
  bn: ["বাঁধ", "ব্যান্ড", "অ্যাসপিরিন", "এসপিরিন", "প্যারাসিটামল", "ওষুধ", "ট্যাবলেট", "ইনজেকশন", "বরফ", "দুধ", "বমি", "লবণ", "তেল", "মধু", "টুথপেস্ট", "চুষ", "কাটুন", "চুন", "মরিচ"],
} as const;

function riskyTermAdded(text: string, cardText: string, lang: CardLang): boolean {
  if (lang === "en") {
    const have = new Set(cardText.toLowerCase().split(/[^a-z]+/));
    const words = text.toLowerCase().split(/[^a-z]+/);
    // "bandage" and "bands" count as "band": compare by start.
    return RISKY.en.some((r) => words.some((w) => w.startsWith(r)) && ![...have].some((w) => w.startsWith(r)));
  }
  const t = text.normalize("NFC");
  const c = cardText.normalize("NFC");
  return RISKY.bn.some((r) => t.includes(r) && !c.includes(r));
}

/** Is the rewritten text still that card step? */
export function stepStillOnCard(text: string, step: string, card: Card, lang: CardLang): boolean {
  const s = text.trim();
  if (!s || s.length > MAX_STEP_CHARS[lang] || s.length > step.length * 1.5 + 20) return false;
  if (lang === "bn" ? !/[\u0980-\u09FF]/.test(s) || /[A-Za-z]{3,}/.test(s) : /[\u0980-\u09FF]/.test(s)) return false;
  const cardText = allowedText(card, lang);
  const cardNumbers = new Set(numbers(cardText));
  if (numbers(s).some((n) => !cardNumbers.has(n))) return false;
  if (riskyTermAdded(s, cardText, lang)) return false;
  const words = tokens(s, lang);
  if (words.length === 0) return false;
  const inStep = new Set(tokens(step, lang));
  const inCard = new Set(tokens(cardText, lang));
  const share = (set: Set<string>) => words.filter((w) => set.has(w)).length / words.length;
  const [stepMin, cardMin] = lang === "en" ? [0.5, 0.7] : [0.4, 0.6];
  return share(inStep) >= stepMin && share(inCard) >= cardMin;
}

/** The first {...} in a reply (some models wrap JSON in text or a code fence). */
function firstObject(reply: string): unknown {
  const start = reply.indexOf("{");
  const end = reply.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(reply.slice(start, end + 1));
  } catch {
    return null;
  }
}

/**
 * The steps to show from an LLM reply, or null when it cannot be used. A step
 * whose words stray from the card is replaced by the card's own words for it.
 */
export function checkRewrite(card: Card, lang: CardLang, reply: string): { steps: string[]; replaced: number } | null {
  const obj = firstObject(reply) as { steps?: unknown } | null;
  if (!obj || !Array.isArray(obj.steps)) return null;
  if (obj.steps.length < MIN_STEPS || obj.steps.length > MAX_STEPS) return null;
  const shown = new Set(shownStepIndexes(card).map((i) => i + 1));
  if (shown.size < MIN_STEPS) return null;
  const seen = new Set<number>();
  const out: string[] = [];
  let replaced = 0;
  for (const raw of obj.steps as unknown[]) {
    const item = raw as { n?: unknown; text?: unknown };
    const n = typeof item?.n === "number" ? item.n : Number(item?.n);
    if (!Number.isInteger(n) || !shown.has(n) || seen.has(n)) return null;
    seen.add(n);
    const step = card.do[lang][n - 1]!;
    if (typeof item.text === "string" && stepStillOnCard(item.text, step, card, lang)) out.push(item.text.trim());
    else {
      out.push(step);
      replaced++;
    }
  }
  return { steps: out, replaced };
}

/** OpenAI-style chat (Groq, Cerebras, OpenRouter) asked for JSON. Models tried in order on 404/429. */
function chatRewriter(name: string, fetchImpl: Fetch, url: string, key: string, models: string[], extra: Record<string, unknown>): Rewriter {
  return {
    name,
    async ask(prompt, signal) {
      let last: unknown = new ProviderError("no_model");
      for (const model of models) {
        try {
          const j = (await postJson(
            fetchImpl,
            url,
            { authorization: `Bearer ${key}` },
            {
              model,
              temperature: 0,
              max_tokens: 1000,
              messages: [
                { role: "system", content: prompt.system },
                { role: "user", content: prompt.user },
              ],
              ...extra,
            },
            signal,
          )) as { choices?: { message?: { content?: unknown } }[] };
          const content = j.choices?.[0]?.message?.content;
          if (typeof content !== "string") throw new ProviderError("no_content");
          return content;
        } catch (err) {
          if (signal.aborted) throw err;
          if (err instanceof ProviderError && (err.message === "http_404" || err.message === "http_429")) last = err;
          else throw err;
        }
      }
      throw last;
    },
  };
}

const set = (v: string | undefined) => (v ?? "").trim();

/** The LLMs that may rewrite a card, from the keys that are set (Groq, then Cerebras, then OpenRouter). */
export function rewritersFromEnv(env: AiEnv = process.env, fetchImpl: Fetch = fetch): Rewriter[] {
  const list: Rewriter[] = [];
  const json = { response_format: { type: "json_object" } };
  if (set(env.GROQ_API_KEY)) {
    list.push(chatRewriter("groq", fetchImpl, "https://api.groq.com/openai/v1/chat/completions", set(env.GROQ_API_KEY), modelList(set(env.GROQ_MODEL) || DEFAULT_GROQ_MODELS), json));
  }
  if (set(env.CEREBRAS_API_KEY)) {
    list.push(
      chatRewriter("cerebras", fetchImpl, "https://api.cerebras.ai/v1/chat/completions", set(env.CEREBRAS_API_KEY), modelList(set(env.CEREBRAS_MODEL) || DEFAULT_CEREBRAS_MODELS), json),
    );
  }
  const orModels = modelList(set(env.OPENROUTER_MODEL));
  if (set(env.OPENROUTER_API_KEY) && orModels.length) {
    list.push(chatRewriter("openrouter", fetchImpl, "https://openrouter.ai/api/v1/chat/completions", set(env.OPENROUTER_API_KEY), orModels, {}));
  }
  return list;
}
