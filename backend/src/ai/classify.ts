// classify(text, lang): what the family's own words say, for Help screen 2.
//
//  - Providers are tried in order (see providers.ts); an error, a 429, bad
//    JSON or no answer in 8 seconds moves on to the next.
//  - If every provider fails, the answer is "not sure" with no type, so the
//    screen keeps the tile's type and never gets stuck.
//  - The danger-word safety net always wins: a danger word makes the urgency
//    "emergency" whatever a model said. A model can raise urgency, never lower it.
//  - One call per text: answers are cached for 1 hour (a failure for 5 minutes),
//    and two requests for the same text at once share one call.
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
  urgency: AiUrgency;
  why: { en: string; bn: string } | null;
  source: Provider["name"] | "none";
  model: string | null;
  /** The danger-word safety net raised the urgency above the model's. */
  raisedBySafetyNet: boolean;
}

export interface ClassifierOptions {
  /** Per provider. */
  timeoutMs?: number;
  cacheMs?: number;
  failureCacheMs?: number;
  now?: () => number;
  log?: (line: string) => void;
}

const RANK: Record<AiUrgency, number> = { unsure: -1, general: 0, routine: 1, urgent: 2, emergency: 3 };

export class Classifier {
  private readonly timeoutMs: number;
  private readonly cacheMs: number;
  private readonly failureCacheMs: number;
  private readonly now: () => number;
  private readonly log: (line: string) => void;
  private cache = new Map<string, { at: number; ttl: number; answer: Promise<Omit<Classification, "raisedBySafetyNet">> }>();

  constructor(
    private readonly providers: Provider[],
    opts: ClassifierOptions = {},
  ) {
    this.timeoutMs = opts.timeoutMs ?? 8_000;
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

  private cached(text: string, lang: "bn" | "en") {
    // The key is a hash, so the cache never holds the text itself.
    const key = createHash("sha256").update(text).digest("hex");
    const hit = this.cache.get(key);
    if (hit && this.now() - hit.at < hit.ttl) return hit.answer;
    const answer = this.ask(text, lang);
    const entry = { at: this.now(), ttl: this.cacheMs, answer };
    this.cache.set(key, entry);
    void answer.then((a) => {
      if (a.source === "none") entry.ttl = this.failureCacheMs;
    });
    if (this.cache.size > 5_000) this.sweep();
    return answer;
  }

  private async ask(text: string, lang: "bn" | "en"): Promise<Omit<Classification, "raisedBySafetyNet">> {
    for (const p of this.providers) {
      const started = this.now();
      try {
        const a = await withTimeout(this.timeoutMs, (signal) => p.ask(text, lang, signal));
        this.log(`[ai] answered by ${p.name} (${a.model}) in ${this.now() - started} ms`);
        return { type: a.type, urgency: a.urgency, why: a.why, source: p.name, model: a.model };
      } catch (err) {
        this.log(`[ai] ${p.name} failed: ${reason(err)}`);
      }
    }
    this.log("[ai] no provider answered: not sure");
    return NOT_SURE;
  }

  private sweep() {
    const now = this.now();
    for (const [k, v] of this.cache) if (now - v.at >= v.ttl) this.cache.delete(k);
  }
}

const NOT_SURE: Omit<Classification, "raisedBySafetyNet"> = { type: null, urgency: "unsure", why: null, source: "none", model: null };

/** A danger word in the text makes it an emergency, whatever the model said. */
function applySafetyNet(text: string, a: Omit<Classification, "raisedBySafetyNet">): Classification {
  if (text && findDangerWords(text).length > 0 && RANK[a.urgency] < RANK.emergency) {
    return { ...a, urgency: "emergency", raisedBySafetyNet: true };
  }
  return { ...a, raisedBySafetyNet: false };
}

/** Run with an abort signal that fires after `ms`; a provider that ignores it still loses the race. */
async function withTimeout<T>(ms: number, fn: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const ctl = new AbortController();
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      ctl.abort();
      reject(new ProviderError("timeout"));
    }, ms);
  });
  try {
    return await Promise.race([fn(ctl.signal), timeout]);
  } finally {
    clearTimeout(timer);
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
