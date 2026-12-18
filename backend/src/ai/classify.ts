// classify(text, lang): what the family's own words say, for Help screen 2.
//
//  - The word-based AI starts at the same time as the first LLM. The LLMs are
//    tried in order (see providers.ts; with today's keys: Groq, then Cerebras);
//    an error, a 402 or 429, bad JSON or no answer in 5 seconds moves on to the
//    next. A provider with a list of models tries the next one at once after a
//    404 or 429, all within its own 5 seconds, so a slow provider never stops
//    the next from getting its turn. The word-based AI runs alongside them, so
//    it may use the whole 8 seconds (it can take ~7 s to wake up).
//  - The whole chain stops after 8 seconds and uses the best answer so far:
//    an LLM's, else the word-based AI's. With none, the answer is "not sure"
//    with no type, so the screen keeps the tile's type and never gets stuck.
//  - The danger-word safety net always wins: a danger word makes the urgency
//    "emergency" whatever a model said. A model can raise urgency, never lower it.
//  - One call per text: answers are cached for 1 hour (a failure for 5 minutes),
//    and two requests for the same text at once share one call. peek() reads
//    the cache without calling anyone, so sending a case never waits for the AI.
//  - The log says which provider answered, never the family's text.
import { createHash } from "node:crypto";
import { findDangerWords } from "../lib/dangerWords.js";
import type { EmergencyType } from "../generated/prisma/client.js";
import { ProviderError, providersFromEnv, type AiEnv, type Provider, type Urgency } from "./providers.js";

/** "unsure" is the "not sure" answer when no provider could read the text. */
export type AiUrgency = Urgency | "unsure";

export interface Classification {
  /** null when no provider answered: keep the tile's type. */
  type: EmergencyType | null;
  /** After the safety net: what the screen shows. */
  urgency: AiUrgency;
  /** What the provider itself said, before the safety net. */
  modelUrgency: AiUrgency;
  why: { en: string; bn: string } | null;
  /** A short name for what it is, e.g. "Headache"; null when the AI gave none. */
  label: { en: string; bn: string } | null;
  source: Provider["name"] | "none";
  model: string | null;
  /** The danger-word safety net raised the urgency above the model's. */
  raisedBySafetyNet: boolean;
}

export interface ClassifierOptions {
  /** Per LLM provider, all its models included (the word-based AI, running alongside, has the whole chain's time). */
  timeoutMs?: number;
  /** The whole chain; then the best answer so far is used. */
  totalMs?: number;
  cacheMs?: number;
  failureCacheMs?: number;
  now?: () => number;
  log?: (line: string) => void;
}

const RANK: Record<AiUrgency, number> = { unsure: -1, general: 0, routine: 1, urgent: 2, emergency: 3 };

export class Classifier {
  private readonly timeoutMs: number;
  private readonly totalMs: number;
  private readonly cacheMs: number;
  private readonly failureCacheMs: number;
  private readonly now: () => number;
  private readonly log: (line: string) => void;
  private cache = new Map<string, { at: number; ttl: number; answer: Promise<Answer>; value?: Answer }>();

  constructor(
    private readonly providers: Provider[],
    opts: ClassifierOptions = {},
  ) {
    this.timeoutMs = opts.timeoutMs ?? 5_000;
    this.totalMs = opts.totalMs ?? 8_000;
    this.cacheMs = opts.cacheMs ?? 60 * 60 * 1000;
    this.failureCacheMs = opts.failureCacheMs ?? 5 * 60 * 1000;
    this.now = opts.now ?? Date.now;
    this.log = opts.log ?? ((line) => console.info(line));
  }

  async classify(text: string, lang: "bn" | "en"): Promise<Classification> {
    const clean = text.trim();
    const answer = clean ? await this.cached(clean, lang) : NOT_SURE;
    return applySafetyNet(clean, answer);
  }

  /** The cached answer for this text if there is one, without calling any provider. */
  peek(text: string): Classification | null {
    const clean = text.trim();
    if (!clean) return null;
    const hit = this.cache.get(keyOf(clean));
    return hit?.value && this.now() - hit.at < hit.ttl ? applySafetyNet(clean, hit.value) : null;
  }

  private cached(text: string, lang: "bn" | "en") {
    // The key is a hash, so the cache never holds the text itself.
    const key = keyOf(text);
    const hit = this.cache.get(key);
    if (hit && this.now() - hit.at < hit.ttl) return hit.answer;
    const answer = this.ask(text, lang);
    const entry: { at: number; ttl: number; answer: Promise<Answer>; value?: Answer } = { at: this.now(), ttl: this.cacheMs, answer };
    this.cache.set(key, entry);
    void answer.then((a) => {
      entry.value = a;
      if (a.source === "none") entry.ttl = this.failureCacheMs;
    });
    if (this.cache.size > 5_000) this.sweep();
    return answer;
  }

  private async ask(text: string, lang: "bn" | "en"): Promise<Answer> {
    const started = this.now();
    const chain = new AbortController();
    const state = { done: false };
    let timer: NodeJS.Timeout | undefined;
    const expired = new Promise<typeof EXPIRED>((resolve) => {
      timer = setTimeout(() => resolve(EXPIRED), this.totalMs);
    });
    const llms = this.providers.filter((p) => p.name !== "obhoy-ai");
    const words = this.providers.find((p) => p.name === "obhoy-ai");
    try {
      // The first LLM and the word-based AI start together.
      const first = llms[0] ? this.try(llms[0], text, lang, chain.signal, state) : null;
      const wordAnswer = words ? this.try(words, text, lang, chain.signal, state, this.totalMs) : Promise.resolve(null);
      let best: Answer | null = null;
      let late = false;
      for (let i = 0; i < llms.length && !best && !late; i++) {
        const r = await Promise.race([i === 0 ? first! : this.try(llms[i]!, text, lang, chain.signal, state), expired]);
        if (r === EXPIRED) late = true;
        else best = r;
      }
      if (!best) {
        // The word-based AI's answer, if it came in time (listed first, so an answer already in wins).
        const r = await Promise.race([wordAnswer, expired]);
        if (r === EXPIRED) late = true;
        else best = r;
      }
      if (late) this.log(`[ai] chain stopped at ${this.totalMs} ms`);
      if (best) {
        this.log(`[ai] answered by ${best.source} (${best.model}) in ${this.now() - started} ms`);
        return best;
      }
      this.log("[ai] no provider answered: not sure");
      return NOT_SURE;
    } finally {
      state.done = true;
      clearTimeout(timer);
      chain.abort(); // stop whatever is still running
    }
  }

  /** One provider: its answer, or null after logging why it failed. */
  private async try(
    p: Provider,
    text: string,
    lang: "bn" | "en",
    chain: AbortSignal,
    state: { done: boolean },
    timeoutMs = this.timeoutMs,
  ): Promise<Answer | null> {
    try {
      const a = await withTimeout(timeoutMs, chain, (signal) => p.ask(text, lang, signal));
      return { type: a.type, urgency: a.urgency, modelUrgency: a.urgency, why: a.why, label: a.label ?? null, source: p.name, model: a.model };
    } catch (err) {
      if (!state.done) this.log(`[ai] ${p.name} failed: ${reason(err)}`);
      return null;
    }
  }

  private sweep() {
    const now = this.now();
    for (const [k, v] of this.cache) if (now - v.at >= v.ttl) this.cache.delete(k);
  }
}

type Answer = Omit<Classification, "raisedBySafetyNet">;
const NOT_SURE: Answer = { type: null, urgency: "unsure", modelUrgency: "unsure", why: null, label: null, source: "none", model: null };
const EXPIRED = Symbol("expired");
const keyOf = (text: string) => createHash("sha256").update(text).digest("hex");

/** A danger word in the text makes it an emergency, whatever the model said. */
function applySafetyNet(text: string, a: Answer): Classification {
  if (text && findDangerWords(text).length > 0 && RANK[a.urgency] < RANK.emergency) {
    return { ...a, urgency: "emergency", raisedBySafetyNet: true };
  }
  return { ...a, raisedBySafetyNet: false };
}

/**
 * Run with an abort signal that fires after `ms` or when the chain stops;
 * a provider that ignores the signal still loses the race.
 */
async function withTimeout<T>(ms: number, chain: AbortSignal, fn: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const ctl = new AbortController();
  let timer: NodeJS.Timeout | undefined;
  let onChain: (() => void) | undefined;
  const timeout = new Promise<never>((_, reject) => {
    const stop = () => {
      ctl.abort();
      reject(new ProviderError("timeout"));
    };
    timer = setTimeout(stop, ms);
    onChain = stop;
    if (chain.aborted) stop();
    else chain.addEventListener("abort", stop, { once: true });
  });
  try {
    return await Promise.race([fn(ctl.signal), timeout]);
  } finally {
    clearTimeout(timer);
    if (onChain) chain.removeEventListener("abort", onChain);
  }
}

/** A failure reason that is safe to log: our own codes, or just the error's kind. */
function reason(err: unknown): string {
  if (err instanceof ProviderError) return err.message;
  if (err instanceof Error) return err.name === "AbortError" || err.name === "TimeoutError" ? "timeout" : err.name;
  return "error";
}

/** The app's classifier, from the keys in backend/.env. */
export function classifierFromEnv(env: AiEnv = process.env): Classifier {
  return new Classifier(providersFromEnv(env));
}
