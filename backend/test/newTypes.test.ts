// The three types added on 19 Dec: breathing trouble, high fever, diarrhoea or
// vomiting. Their danger questions, hospital needs, the AI prompt, first aid,
// and that Help's words reach them. Runs against the seeded demo database.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import request from "supertest";
import { Classifier } from "../src/ai/classify.js";
import { SYSTEM_PROMPT, parseLlmJson, providersFromEnv } from "../src/ai/providers.js";
import { createApp } from "../src/app.js";
import { LoginLimiter } from "../src/auth/loginLimiter.js";
import { CaseService } from "../src/cases/service.js";
import { CaseLimiter } from "../src/cases/caseLimiter.js";
import { chooseCard, loadCards } from "../src/firstAid/cards.js";
import { DANGER_QUESTIONS, EMERGENCY_TYPES, REQUIREMENTS, TIME_CRITICAL, assessDanger } from "../src/lib/catalog.js";
import type { Notifier } from "../src/notify.js";
import { prisma } from "./helpers.js";

const NEW_TYPES = ["breathing", "fever", "vomiting"] as const;

/** A fake Groq that reads the words the way the prompt's examples teach. */
function typeFor(text: string): string {
  const t = text.toLowerCase();
  if (t.includes("pregnant")) return "maternal";
  if (t.includes("shash") || t.includes("hapani")) return "breathing";
  if (t.includes("jor")) return "fever";
  if (t.includes("paikhana") || t.includes("bomi")) return "vomiting";
  return "other";
}
const fakeFetch = (async (_url: string, init: RequestInit) => {
  const body = JSON.parse(String(init.body)) as { messages: { role: string; content: string }[] };
  const text = body.messages.at(-1)!.content;
  const answer = { type: typeFor(text), urgency: "urgent", why_en: "Needs a doctor today.", why_bn: "আজই ডাক্তার দেখানো দরকার।" };
  return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(answer) } }] }), { status: 200 });
}) as typeof fetch;
const notifier: Notifier = { toCase: () => {}, toHospital: () => {}, toRadar: () => {} };
const ai = new Classifier(providersFromEnv({ GROQ_API_KEY: "test-groq", OBHOY_AI_URL: "" }, fakeFetch), { log: () => {} });
const app = createApp({
  prisma,
  limiter: new LoginLimiter(),
  cases: new CaseService(prisma, { notifier, classifier: ai }),
  caseLimiter: new CaseLimiter({ perPhone: 1000, perIp: 1000 }),
});

describe("the three new types", () => {
  it("are known types with four draft danger questions each", () => {
    for (const t of NEW_TYPES) {
      assert.ok((EMERGENCY_TYPES as readonly string[]).includes(t), t);
      assert.equal(DANGER_QUESTIONS[t].length, 4, t);
      assert.ok(DANGER_QUESTIONS[t].every((q) => q.id.startsWith(`${t}.`)), t);
    }
    assert.ok(DANGER_QUESTIONS.vomiting.find((q) => q.id === "vomiting.blood")?.bleeding, "blood in vomit or stool asks the blood group");
  });

  it("need a medicine doctor and an emergency or HDU bed; breathing can use an ICU bed and is time-critical", () => {
    for (const t of NEW_TYPES) {
      assert.deepEqual(REQUIREMENTS[t].specialists, ["medicine"]);
      assert.equal(REQUIREMENTS[t].units[0], "emergency");
      assert.ok(REQUIREMENTS[t].units.includes("hdu"));
    }
    assert.ok(REQUIREMENTS.breathing.units.includes("icu"));
    assert.ok(TIME_CRITICAL.has("breathing"));
    assert.ok(!TIME_CRITICAL.has("fever") && !TIME_CRITICAL.has("vomiting"));
  });

  it("a yes to any of their questions is red", () => {
    for (const t of NEW_TYPES) {
      for (const q of DANGER_QUESTIONS[t]) {
        const answers = Object.fromEntries(DANGER_QUESTIONS[t].map((x) => [x.id, x.id === q.id]));
        const a = assessDanger(t, answers);
        assert.equal(a.level, "red", q.id);
        assert.equal(a.bleeding, !!q.bleeding, q.id);
      }
    }
  });

  it("every answer No: breathing stays Serious (time-critical), fever and vomiting can be Stable", () => {
    const allNo = (t: (typeof NEW_TYPES)[number]) => Object.fromEntries(DANGER_QUESTIONS[t].map((q) => [q.id, false]));
    assert.equal(assessDanger("breathing", allNo("breathing")).level, "amber");
    assert.equal(assessDanger("fever", allNo("fever")).level, "green");
    assert.equal(assessDanger("vomiting", allNo("vomiting")).level, "green");
  });

  it("the AI prompt lists them with Bangla and Banglish examples, and its answer is accepted", () => {
    for (const w of ['"breathing"', '"fever"', '"vomiting"', "shash kosto", "onek jor", "patla paikhana", "শ্বাসকষ্ট", "অনেক জ্বর", "বারবার বমি"]) {
      assert.ok(SYSTEM_PROMPT.includes(w), w);
    }
    const a = parseLlmJson(JSON.stringify({ type: "fever", urgency: "urgent", why_en: "High fever.", why_bn: "তীব্র জ্বর।" }));
    assert.equal(a.type, "fever");
  });

  it("first aid: breathing, fever and vomiting get their own cards; fits with fever gets the fits card", () => {
    const file = loadCards();
    assert.equal(chooseCard(file, { type: "breathing" }).card.id, "breathing-difficulty");
    assert.equal(chooseCard(file, { type: "fever" }).card.id, "high-fever");
    assert.equal(chooseCard(file, { type: "vomiting" }).card.id, "diarrhoea-dehydration");
    assert.equal(chooseCard(file, { type: "fever", danger: { "fever.fits": true } }).card.id, "seizure");
  });

  for (const [words, type] of [
    ["she is pregnant and has pain", "maternal"],
    ["ammur shash kosto hocche", "breathing"],
    ["abbur onek jor 3 din dhore", "fever"],
    ["patla paikhana hocche sokal theke", "vomiting"],
  ] as const) {
    it(`Help's words "${words}" get the ${type} questions`, async () => {
      const res = await request(app).post("/cases/assess").send({ lang: "en", text: words, danger: {} });
      assert.equal(res.status, 200, JSON.stringify(res.body));
      assert.equal(res.body.type, type);
      assert.equal(res.body.typeSource, "ai");
      assert.deepEqual(
        res.body.questions.map((q: { id: string }) => q.id),
        DANGER_QUESTIONS[type].map((q) => q.id),
      );
    });
  }

  it("a yes on a new type's question sent from Help makes the case red", async () => {
    const res = await request(app).post("/cases/assess").send({ type: "vomiting", lang: "en", text: "", danger: { "vomiting.water": true } });
    assert.equal(res.status, 200);
    assert.equal(res.body.level, "red");
  });
});
