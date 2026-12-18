// The AI chain (src/ai) with a fake fetch: no network. Each provider's real
// request and parsing code runs; only the HTTP answers are made up.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Classifier } from "../src/ai/classify.js";
import { parseLlmJson, providersFromEnv, type AiEnv } from "../src/ai/providers.js";

type Reply = { status?: number; body?: unknown } | "hang" | "throw";

/** A fetch that answers by host, and records which hosts were called. */
function fakeFetch(replies: Partial<Record<"openrouter" | "gemini" | "groq" | "cerebras" | "obhoy-ai", Reply>>) {
  const calls: string[] = [];
  const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const who = url.includes("openrouter")
      ? "openrouter"
      : url.includes("googleapis")
        ? "gemini"
        : url.includes("groq")
          ? "groq"
          : url.includes("cerebras")
            ? "cerebras"
            : "obhoy-ai";
    calls.push(who);
    const r = replies[who] ?? { status: 500, body: {} };
    if (r === "throw") throw new TypeError("fetch failed");
    if (r === "hang") {
      return new Promise((_, reject) => init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError"))));
    }
    return new Response(JSON.stringify(r.body ?? {}), { status: r.status ?? 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  return { fetchImpl, calls };
}

const ENV: AiEnv = {
  OPENROUTER_API_KEY: "test-openrouter",
  OPENROUTER_MODEL: "some/free-model:free",
  GEMINI_API_KEY: "test-gemini",
  OBHOY_AI_URL: "https://obhoy-ai.test",
};

const llmJson = (o: Record<string, unknown>) => JSON.stringify({ type: "heart", urgency: "urgent", why_en: "Chest pain.", why_bn: "বুকে ব্যথা।", ...o });
const openrouterSays = (content: string): Reply => ({ body: { choices: [{ message: { content } }] } });
const geminiSays = (text: string): Reply => ({ body: { candidates: [{ content: { parts: [{ text }] } }] } });
const groqSays = openrouterSays;
const wordAiSays: Reply = { body: { type: "heart", urgency: "emergency", confidence: 0.9, reasons: ["chest", "pain"], model: "obhoy-classifier-4" } };

function classifier(replies: Parameters<typeof fakeFetch>[0], env: AiEnv = ENV, opts: ConstructorParameters<typeof Classifier>[1] = {}) {
  const { fetchImpl, calls } = fakeFetch(replies);
  const logs: string[] = [];
  const c = new Classifier(providersFromEnv(env, fetchImpl), { timeoutMs: 50, log: (l) => logs.push(l), ...opts });
  return { c, calls, logs };
}

describe("AI providers, in order", () => {
  it("uses OpenRouter when it answers", async () => {
    const { c, calls } = classifier({ openrouter: openrouterSays(llmJson({})) });
    const a = await c.classify("buke betha", "bn");
    assert.deepEqual([a.source, a.type, a.urgency, a.why?.en], ["openrouter", "heart", "urgent", "Chest pain."]);
    assert.deepEqual(calls, ["openrouter", "obhoy-ai"], "the word-based AI starts with the first LLM");
  });

  it("moves to Gemini on a 429 from OpenRouter", async () => {
    const { c, calls } = classifier({ openrouter: { status: 429 }, gemini: geminiSays(llmJson({ type: "stroke" })) });
    const a = await c.classify("mukh beke gese", "bn");
    assert.deepEqual([a.source, a.type], ["gemini", "stroke"]);
    assert.deepEqual(calls, ["openrouter", "obhoy-ai", "gemini"]);
  });

  it("moves on when a provider doesn't answer in time", async () => {
    const { c, calls } = classifier({ openrouter: "hang", gemini: geminiSays(llmJson({})) });
    const a = await c.classify("buke betha", "en");
    assert.equal(a.source, "gemini");
    assert.deepEqual(calls, ["openrouter", "obhoy-ai", "gemini"]);
  });

  it("uses Groq when that is the key set, instead of Gemini", async () => {
    const env = { ...ENV, GEMINI_API_KEY: "", GROQ_API_KEY: "test-groq" };
    const { c, calls } = classifier({ openrouter: "throw", groq: groqSays(llmJson({ type: "burns" })) }, env);
    const a = await c.classify("agune pure gese", "bn");
    assert.deepEqual([a.source, a.type], ["groq", "burns"]);
    assert.deepEqual(calls, ["openrouter", "obhoy-ai", "groq"]);
  });

  it("falls back to the word-based AI when both LLMs fail", async () => {
    const { c, calls } = classifier({ openrouter: { status: 500 }, gemini: { status: 429 }, "obhoy-ai": wordAiSays });
    const a = await c.classify("chest pain hocche, ghamche", "bn");
    assert.deepEqual([a.source, a.type, a.urgency], ["obhoy-ai", "heart", "emergency"]);
    assert.match(a.why!.en, /chest, pain/);
    assert.deepEqual(calls, ["openrouter", "obhoy-ai", "gemini"]);
  });

  it("answers 'not sure' with no type when every provider fails, so the tile is kept", async () => {
    const { c, calls } = classifier({ openrouter: "throw", gemini: "hang", "obhoy-ai": { status: 503 } });
    const a = await c.classify("kichu ekta hoyeche", "bn");
    assert.deepEqual([a.source, a.type, a.urgency, a.why], ["none", null, "unsure", null]);
    assert.deepEqual(calls, ["openrouter", "obhoy-ai", "gemini"]);
  });

  it("an LLM's answer wins over the word-based AI's, even when that came first", async () => {
    const { c } = classifier({ openrouter: { status: 500 }, gemini: geminiSays(llmJson({ type: "stroke" })), "obhoy-ai": wordAiSays });
    assert.equal((await c.classify("mukh beke gese", "bn")).source, "gemini");
  });
});

describe("the whole chain has one deadline", () => {
  it("stops at the deadline and uses the best answer so far", async () => {
    const { c, logs } = classifier({ openrouter: "hang", "obhoy-ai": wordAiSays }, ENV, { timeoutMs: 5_000, totalMs: 80 });
    const started = Date.now();
    const a = await c.classify("chest pain hocche", "bn");
    assert.ok(Date.now() - started < 1_000, "did not wait for the hanging LLM");
    assert.equal(a.source, "obhoy-ai");
    assert.ok(logs.some((l) => l.includes("chain stopped at 80 ms")));
  });

  it("the word-based AI may take longer than one LLM's time, up to the deadline", async () => {
    const slowWords = (async (input: string | URL | Request) => {
      if (!String(input).includes("obhoy-ai")) return new Response("{}", { status: 500 });
      await new Promise((r) => setTimeout(r, 60));
      return new Response(JSON.stringify((wordAiSays as { body: unknown }).body), { status: 200 });
    }) as typeof fetch;
    const c = new Classifier(providersFromEnv(ENV, slowWords), { timeoutMs: 20, totalMs: 500, log: () => {} });
    assert.equal((await c.classify("chest pain hocche", "bn")).source, "obhoy-ai");
  });

  it("with no answer by the deadline: 'not sure', so the screen keeps the tile", async () => {
    const { c } = classifier({ openrouter: "hang", "obhoy-ai": "hang" }, ENV, { timeoutMs: 5_000, totalMs: 80 });
    const a = await c.classify("kichu ekta", "bn");
    assert.deepEqual([a.source, a.urgency], ["none", "unsure"]);
  });

  it("peek() reads only the cache and never calls a provider", async () => {
    const { c, calls } = classifier({ openrouter: openrouterSays(llmJson({})) });
    assert.equal(c.peek("buke betha"), null);
    assert.deepEqual(calls, []);
    await c.classify("buke betha", "bn");
    assert.equal(c.peek(" buke betha ")?.source, "openrouter");
    assert.equal(calls.filter((x) => x === "openrouter").length, 1);
  });

  it("skips a provider with no key", async () => {
    const { c, calls } = classifier({ "obhoy-ai": wordAiSays }, { OBHOY_AI_URL: "https://obhoy-ai.test" });
    assert.equal((await c.classify("buke betha", "bn")).source, "obhoy-ai");
    assert.deepEqual(calls, ["obhoy-ai"]);
  });
});

describe("Cerebras, after Groq and before the word model", () => {
  const GC: AiEnv = { GROQ_API_KEY: "test-groq", CEREBRAS_API_KEY: "test-cerebras", OBHOY_AI_URL: "https://obhoy-ai.test" };

  it("comes second: Groq, then Cerebras, then the word model", () => {
    const names = providersFromEnv({ ...GC, OPENROUTER_API_KEY: "", GEMINI_API_KEY: "" }).map((p) => p.name);
    assert.deepEqual(names, ["groq", "cerebras", "obhoy-ai"]);
  });

  it("answers when Groq is busy (429) or out of credit (402)", async () => {
    for (const status of [429, 402]) {
      const { c, calls, logs } = classifier({ groq: { status }, cerebras: groqSays(llmJson({ type: "snakebite", urgency: "emergency" })) }, GC);
      const a = await c.classify("paye kisu kamrise", "bn");
      assert.deepEqual([status, a.source, a.type], [status, "cerebras", "snakebite"]);
      assert.deepEqual(calls.filter((x) => x !== "obhoy-ai"), ["groq", ...(status === 429 ? ["groq", "groq"] : []), "cerebras"], "a 429 tries Groq's other models first");
      assert.ok(logs.some((l) => l.includes("answered by cerebras")), logs.join("\n"));
    }
  });

  it("a 402 or 429 from Cerebras falls through to the word model", async () => {
    for (const status of [402, 429]) {
      const { c } = classifier({ groq: { status: 500 }, cerebras: { status }, "obhoy-ai": wordAiSays }, GC);
      assert.equal((await c.classify("buke betha", "bn")).source, "obhoy-ai");
    }
  });

  it("uses CEREBRAS_MODEL, or gpt-oss-120b then qwen-3.8-27b", async () => {
    const models: string[] = [];
    const fetchImpl = (async (_input: string | URL | Request, init?: RequestInit) => {
      models.push(String(JSON.parse(String(init?.body)).model));
      return new Response("{}", { status: 429 });
    }) as typeof fetch;
    await new Classifier(providersFromEnv({ CEREBRAS_API_KEY: "k", OBHOY_AI_URL: "" }, fetchImpl), { log: () => {} }).classify("jor", "bn");
    assert.deepEqual(models, ["gpt-oss-120b", "qwen-3.8-27b"]);
    models.length = 0;
    await new Classifier(providersFromEnv({ CEREBRAS_API_KEY: "k", CEREBRAS_MODEL: "my-model", OBHOY_AI_URL: "" }, fetchImpl), { log: () => {} }).classify("jor", "bn");
    assert.deepEqual(models, ["my-model"]);
  });

  it("with no CEREBRAS_API_KEY it is left out cleanly: never called, never logged as failing", async () => {
    const env = { GROQ_API_KEY: "test-groq", CEREBRAS_API_KEY: "  ", CEREBRAS_MODEL: "gpt-oss-120b", OBHOY_AI_URL: "https://obhoy-ai.test" };
    assert.ok(!providersFromEnv(env).some((p) => p.name === "cerebras"));
    const { c, calls, logs } = classifier({ groq: { status: 500 }, "obhoy-ai": wordAiSays }, env);
    assert.equal((await c.classify("buke betha", "bn")).source, "obhoy-ai");
    assert.ok(!calls.includes("cerebras"));
    assert.ok(!logs.some((l) => l.includes("cerebras")), logs.join("\n"));
  });

  it("gets its turn when Groq hangs: each provider has 5 seconds, the chain 8", async () => {
    const { c, calls } = classifier({ groq: "hang", cerebras: groqSays(llmJson({ type: "stroke" })) }, GC, { timeoutMs: 60, totalMs: 100 });
    const started = Date.now();
    const a = await c.classify("mukh beke gese", "bn");
    assert.deepEqual([a.source, a.type], ["cerebras", "stroke"]);
    assert.equal(calls.filter((x) => x === "groq").length, 1, "a hanging Groq hands over to Cerebras, not to Groq's next model");
    assert.ok(Date.now() - started < 500);
  });

  it("sends the key as a Bearer header to api.cerebras.ai, and asks for JSON", async () => {
    const seen: { url: string; auth: string | null; body: Record<string, unknown> }[] = [];
    const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
      seen.push({ url: String(input), auth: new Headers(init?.headers).get("authorization"), body: JSON.parse(String(init?.body)) });
      return new Response(JSON.stringify({ choices: [{ message: { content: llmJson({}) } }] }), { status: 200 });
    }) as typeof fetch;
    await new Classifier(providersFromEnv({ CEREBRAS_API_KEY: "test-cerebras", OBHOY_AI_URL: "" }, fetchImpl), { log: () => {} }).classify("buke betha", "bn");
    assert.equal(seen[0]!.url, "https://api.cerebras.ai/v1/chat/completions");
    assert.equal(seen[0]!.auth, "Bearer test-cerebras");
    assert.deepEqual(seen[0]!.body.response_format, { type: "json_object" });
    assert.ok(!seen[0]!.url.includes("test-cerebras"));
  });
});

describe("a list of models per provider", () => {
  /** A fetch that answers by model name, and records which models were asked. */
  function byModel(replies: Record<string, number | string | "hang">) {
    const asked: string[] = [];
    const fetchImpl = (async (_input: string | URL | Request, init?: RequestInit) => {
      const model = String(JSON.parse(String(init?.body)).model);
      asked.push(model);
      const r = replies[model] ?? 500;
      if (r === "hang") {
        return new Promise((_, reject) => init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError"))));
      }
      if (typeof r === "number") return new Response("{}", { status: r });
      return new Response(JSON.stringify({ choices: [{ message: { content: r } }] }), { status: 200 });
    }) as typeof fetch;
    return { fetchImpl, asked };
  }

  it("a 404 or 429 moves straight to the next model of the same provider", async () => {
    const { fetchImpl, asked } = byModel({ gone: 404, busy: 429, works: llmJson({ type: "stroke" }) });
    const env = { GROQ_API_KEY: "test-groq", GROQ_MODEL: " gone, busy ,works,gone", OBHOY_AI_URL: "" };
    const c = new Classifier(providersFromEnv(env, fetchImpl), { log: () => {} });
    const a = await c.classify("mukh beke gese", "bn");
    assert.deepEqual([a.source, a.model, a.type], ["groq", "works", "stroke"]);
    assert.deepEqual(asked, ["gone", "busy", "works"], "in order, each once");
  });

  it("any other failure ends the provider: the next provider is tried, not the next model", async () => {
    const { fetchImpl, asked } = byModel({ broken: 500, spare: llmJson({}), "groq-model": llmJson({ type: "burns" }) });
    const env = { OPENROUTER_API_KEY: "k", OPENROUTER_MODEL: "broken,spare", GROQ_API_KEY: "k", GROQ_MODEL: "groq-model", OBHOY_AI_URL: "" };
    const a = await new Classifier(providersFromEnv(env, fetchImpl), { log: () => {} }).classify("agune pure gese", "bn");
    assert.deepEqual([a.source, a.type], ["groq", "burns"]);
    assert.deepEqual(asked, ["broken", "groq-model"]);
  });

  it("every model gone or busy: the provider fails and the chain moves on", async () => {
    const { fetchImpl, asked } = byModel({ a: 429, b: 404 });
    const env = { OPENROUTER_API_KEY: "k", OPENROUTER_MODEL: "a,b", OBHOY_AI_URL: "" };
    const logs: string[] = [];
    const r = await new Classifier(providersFromEnv(env, fetchImpl), { log: (l) => logs.push(l) }).classify("kichu ekta", "bn");
    assert.equal(r.source, "none");
    assert.deepEqual(asked, ["a", "b"]);
    assert.ok(logs.some((l) => l.includes("openrouter failed: http_404")));
  });

  it("Groq's default list: gpt-oss-120b, then gpt-oss-20b, then qwen", async () => {
    const { fetchImpl, asked } = byModel({ "openai/gpt-oss-120b": 429, "openai/gpt-oss-20b": 404, "qwen/qwen3.8-27b": llmJson({}) });
    const a = await new Classifier(providersFromEnv({ GROQ_API_KEY: "k", OBHOY_AI_URL: "" }, fetchImpl), { log: () => {} }).classify("buke betha", "bn");
    assert.equal(a.model, "qwen/qwen3.8-27b");
    assert.deepEqual(asked, ["openai/gpt-oss-120b", "openai/gpt-oss-20b", "qwen/qwen3.8-27b"]);
  });

  it("a provider's 5 seconds cover all its models: a slow model hands over to the next provider", async () => {
    const { fetchImpl, asked } = byModel({ slow: "hang", quick: llmJson({ type: "heart" }), "cb-model": llmJson({ type: "dengue" }) });
    const env = { GROQ_API_KEY: "k", GROQ_MODEL: "slow,quick", CEREBRAS_API_KEY: "k", CEREBRAS_MODEL: "cb-model", OBHOY_AI_URL: "" };
    const logs: string[] = [];
    const started = Date.now();
    const a = await new Classifier(providersFromEnv(env, fetchImpl), { timeoutMs: 60, totalMs: 2_000, log: (l) => logs.push(l) }).classify("jor", "bn");
    assert.deepEqual([a.source, a.model, a.type], ["cerebras", "cb-model", "dengue"]);
    assert.deepEqual(asked, ["slow", "cb-model"]);
    assert.ok(Date.now() - started < 1_000, "about one provider's time, not the whole chain's");
    assert.ok(logs.some((l) => l.includes("groq failed: timeout")), logs.join("\n"));
  });

  it("the whole chain's deadline still holds with many providers", async () => {
    const { fetchImpl, asked } = byModel({ a: "hang", b: "hang", c: "hang" });
    const env = { OPENROUTER_API_KEY: "k", OPENROUTER_MODEL: "a", GROQ_API_KEY: "k", GROQ_MODEL: "b", CEREBRAS_API_KEY: "k", CEREBRAS_MODEL: "c", OBHOY_AI_URL: "" };
    const started = Date.now();
    const r = await new Classifier(providersFromEnv(env, fetchImpl), { timeoutMs: 60, totalMs: 100, log: () => {} }).classify("jor", "bn");
    assert.equal(r.source, "none");
    assert.ok(Date.now() - started < 500);
    assert.deepEqual(asked.slice(0, 2), ["a", "b"]);
    assert.ok(!asked.includes("c"), "the third provider never started: time was up");
  });
});

describe("bad JSON is a failure", () => {
  for (const [what, content] of [
    ["not JSON at all", "It sounds like a heart problem."],
    ["a type outside the app's list", llmJson({ type: "cancer" })],
    ["an urgency outside the app's list", llmJson({ urgency: "critical" })],
    ["a missing field", JSON.stringify({ type: "heart", urgency: "urgent" })],
  ] as const) {
    it(`moves on for ${what}`, async () => {
      const { c } = classifier({ openrouter: openrouterSays(content), gemini: geminiSays(llmJson({ type: "dengue" })) });
      const a = await c.classify("jor ar gaye betha", "bn");
      assert.deepEqual([a.source, a.type], ["gemini", "dengue"]);
    });
  }

  it("reads JSON wrapped in a ``` fence", () => {
    assert.equal(parseLlmJson("```json\n" + llmJson({ type: "child" }) + "\n```").type, "child");
  });
});

describe("the short name for what it is", () => {
  it("is read when the AI gives it in both languages, and is null otherwise", () => {
    assert.deepEqual(parseLlmJson(llmJson({ type: "other", label_en: "Headache", label_bn: "মাথাব্যথা" })).label, { en: "Headache", bn: "মাথাব্যথা" });
    assert.equal(parseLlmJson(llmJson({})).label, null);
    assert.equal(parseLlmJson(llmJson({ label_en: "Headache" })).label, null, "one language only: no name");
  });

  it("a bad name never spoils a good answer", () => {
    const a = parseLlmJson(llmJson({ type: "stroke", label_en: 42, label_bn: "x".repeat(500) }));
    assert.deepEqual([a.type, a.label], ["stroke", null]);
  });

  it("reaches the classification, and the word model gives none and names no model", async () => {
    const { c } = classifier({ openrouter: openrouterSays(llmJson({ label_en: "Chest pain", label_bn: "বুকে ব্যথা" })) });
    assert.deepEqual((await c.classify("buke betha", "bn")).label, { en: "Chest pain", bn: "বুকে ব্যথা" });
    const w = classifier({ openrouter: { status: 500 }, gemini: { status: 500 }, "obhoy-ai": wordAiSays });
    const a = await w.c.classify("buke betha", "bn");
    assert.equal(a.label, null);
    assert.doesNotMatch(`${a.why?.en} ${a.why?.bn}`, /model|মডেল|Obhoy/i);
  });
});

describe("the danger-word safety net always wins", () => {
  it("a danger word makes a 'routine' answer an emergency", async () => {
    const { c } = classifier({ openrouter: openrouterSays(llmJson({ type: "other", urgency: "routine" })) });
    const a = await c.classify("abbu oggan", "bn");
    assert.deepEqual([a.urgency, a.raisedBySafetyNet, a.source], ["emergency", true, "openrouter"]);
    assert.equal(a.modelUrgency, "routine", "what the model itself said is kept");
  });

  it("an emergency stays an emergency even when no provider answers", async () => {
    const { c } = classifier({ openrouter: "throw", gemini: "throw", "obhoy-ai": "throw" });
    assert.equal((await c.classify("shash nicche na", "bn")).urgency, "emergency");
  });

  it("a model can raise the urgency: no danger word, 'emergency' stays", async () => {
    const { c } = classifier({ openrouter: openrouterSays(llmJson({ urgency: "emergency" })) });
    const a = await c.classify("buke onek chap", "bn");
    assert.deepEqual([a.urgency, a.raisedBySafetyNet], ["emergency", false]);
  });
});

describe("one call per text, and private logs", () => {
  it("caches the same text for an hour", async () => {
    let now = 0;
    const { c, calls } = classifier({ openrouter: openrouterSays(llmJson({})) }, ENV, { now: () => now });
    await c.classify("buke betha", "bn");
    await c.classify("  buke betha ", "en");
    await Promise.all([c.classify("buke betha", "bn"), c.classify("buke betha", "bn")]);
    const llmCalls = () => calls.filter((x) => x === "openrouter").length;
    assert.equal(llmCalls(), 1);
    now += 61 * 60 * 1000;
    await c.classify("buke betha", "bn");
    assert.equal(llmCalls(), 2);
  });

  it("logs which provider answered, never the text", async () => {
    const secret = "amar ma er buke betha 01712345678";
    const { c, logs } = classifier({ openrouter: { status: 429 }, gemini: geminiSays(llmJson({})) });
    await c.classify(secret, "bn");
    assert.ok(logs.some((l) => l.includes("answered by gemini")));
    assert.ok(logs.some((l) => l.includes("openrouter failed: http_429")));
    assert.ok(logs.every((l) => !l.includes("buke") && !l.includes("01712345678")), logs.join("\n"));
  });

  it("sends the key in a header, never in the URL", async () => {
    const urls: string[] = [];
    const headers: Headers[] = [];
    const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
      urls.push(String(input));
      headers.push(new Headers(init?.headers));
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: llmJson({}) }] } }] }), { status: 200 });
    }) as typeof fetch;
    const c = new Classifier(providersFromEnv({ GEMINI_API_KEY: "test-gemini", OBHOY_AI_URL: "" }, fetchImpl), { log: () => {} });
    await c.classify("buke betha", "bn");
    assert.ok(urls.every((u) => !u.includes("test-gemini")));
    assert.equal(headers[0]!.get("x-goog-api-key"), "test-gemini");
  });
});
