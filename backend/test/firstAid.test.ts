// First-aid cards: which card a case gets, the OFF list (never shown, and
// never swapped for the next-best card, so a snakebite never gets the
// heavy-bleeding card's tight band), the checks on an LLM's rewrite, and the
// card's own first steps when the LLMs fail. The LLMs here are fakes; the
// endpoint test runs against the seeded demo database and deletes its case.
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import request from "supertest";
import { createApp } from "../src/app.js";
import { LoginLimiter } from "../src/auth/loginLimiter.js";
import { CaseService } from "../src/cases/service.js";
import { CaseLimiter } from "../src/cases/caseLimiter.js";
import { EMERGENCY_TYPES } from "../src/lib/catalog.js";
import { GENERAL_CARD, OFF_CARDS, chooseCard, heldBandStep, loadCards, shownStepIndexes, type Card, type CardLang } from "../src/firstAid/cards.js";
import { checkRewrite, fallbackSteps, stepStillOnCard, type Rewriter } from "../src/firstAid/rewrite.js";
import { FirstAid } from "../src/firstAid/firstAid.js";
import { keepBeds, prisma } from "./helpers.js";

const file = loadCards();
const card = (id: string): Card => file.cards.find((c) => c.id === id)!;
const pick = (type: (typeof EMERGENCY_TYPES)[number], words = "", danger: Record<string, boolean> = {}) => chooseCard(file, { type, words, danger }).card.id;
const TIGHT_BAND = /tourniquet|tight band|বাঁধ/i;

/** A fake LLM that answers with `reply` (or throws, or never answers) and counts its calls. */
function fakeLlm(reply: string | Error | "hang", name = "fake"): Rewriter & { calls: number } {
  const llm = {
    name,
    calls: 0,
    ask(_p: unknown, signal: AbortSignal): Promise<string> {
      llm.calls++;
      // Hangs until its time runs out, as a real call would (AbortSignal.timeout's
      // timer doesn't keep Node running, so a promise that never settles ends the test early).
      if (reply === "hang") {
        return new Promise((_resolve, reject) => {
          const keepAlive = setTimeout(() => undefined, 60_000);
          signal.addEventListener("abort", () => {
            clearTimeout(keepAlive);
            reject(signal.reason);
          }, { once: true });
        });
      }
      return reply instanceof Error ? Promise.reject(reply) : Promise.resolve(reply);
    },
  };
  return llm;
}
const input = (over: Partial<{ key: string; type: (typeof EMERGENCY_TYPES)[number]; danger: Record<string, boolean>; words: string }> = {}) => ({
  key: over.key ?? `k-${Math.random()}`,
  type: over.type ?? "injury",
  danger: over.danger ?? {},
  words: over.words ?? "",
});

describe("cards.json", () => {
  it("has the general card and every OFF card, with Do steps in both languages", () => {
    const ids = new Set(file.cards.map((c) => c.id));
    assert.ok(ids.has(GENERAL_CARD));
    for (const id of OFF_CARDS) assert.ok(ids.has(id), id);
    for (const c of file.cards) assert.equal(c.do.en.length, c.do.bn.length, c.id);
  });

  it("only the heavy-bleeding card holds the tight band (tourniquet)", () => {
    const withBand = file.cards.filter((c) => [...c.do.en, ...c.do.bn].some((s) => /tourniquet|tight band/i.test(s))).map((c) => c.id);
    assert.deepEqual(withBand, ["severe-bleeding"]);
  });
});

describe("chooseCard: matching", () => {
  it("picks the card from English, Banglish and Bangla words", () => {
    assert.equal(pick("injury", "my brother cut his leg, heavy bleeding"), "severe-bleeding");
    assert.equal(pick("child", "baby has high fever, jor"), "high-fever");
    assert.equal(pick("poisoning", "she took too many sleeping pills"), "medicine-overdose");
    assert.equal(pick("burns", "আগুনে পুড়ে গেছে"), "burn");
  });

  it("uses a danger answer, then the type's own card, when the words say little", () => {
    assert.equal(pick("injury", "", { "injury.bleeding": true }), "severe-bleeding");
    assert.equal(pick("injury", "", { "injury.spine": true }), "road-accident-spine");
    assert.equal(pick("stroke"), "stroke");
    assert.equal(pick("dengue"), "dengue-warning");
    assert.equal(pick("burns", "gorom pani pore geche"), "burn");
  });

  it("no match: the general card", () => {
    assert.equal(pick("other", "something is wrong"), GENERAL_CARD);
    assert.equal(pick("injury"), GENERAL_CARD);
    assert.equal(pick("child"), GENERAL_CARD);
  });

  it("matches whole Latin words only ('shape' is not a snake, 'cutlery' is not a cut)", () => {
    assert.equal(pick("other", "the shape of his arm looks wrong"), GENERAL_CARD);
    assert.equal(pick("other", "dropped the cutlery"), GENERAL_CARD);
  });
});

describe("chooseCard: the OFF list", () => {
  it("never returns an OFF card, for any type and any card's own match words", () => {
    for (const type of EMERGENCY_TYPES) {
      for (const c of file.cards) {
        for (const words of [...c.match.en, ...c.match.banglish, ...c.match.bn]) {
          const got = chooseCard(file, { type, words }).card.id;
          assert.ok(!OFF_CARDS.has(got), `${type} + "${words}" gave ${got}`);
        }
      }
    }
  });

  it("an OFF card's type or words give the general card, never the next-best card", () => {
    assert.equal(pick("heart", "chest pain and sweating"), GENERAL_CARD);
    assert.equal(pick("heart"), GENERAL_CARD);
    assert.equal(pick("poisoning", "kitnashok kheyeche"), GENERAL_CARD);
    assert.equal(pick("poisoning", "", { "poisoning.pesticide": true }), GENERAL_CARD);
    // medicine-overdose's flag: self-harm words would call for the (OFF) suicidal-thoughts card.
    assert.equal(pick("poisoning", "took pills, wants to kill herself"), GENERAL_CARD);
    assert.equal(pick("other", "আত্মহত্যা করতে চায়"), GENERAL_CARD);
  });

  it("a snakebite never gets the heavy-bleeding card or its tight band", () => {
    const snake: [(typeof EMERGENCY_TYPES)[number], string, Record<string, boolean>][] = [
      ["snakebite", "heavy bleeding from the bite, blood won't stop", { "snakebite.bleeding": true }],
      ["injury", "snake bit him on the leg and it is bleeding a lot", { "injury.bleeding": true }],
      ["other", "shap e kamrise, onek rokto porche", { "other.bleeding": true }],
      ["injury", "সাপে কামড় দিয়েছে, অনেক রক্ত পড়ছে", {}],
    ];
    for (const [type, words, danger] of snake) {
      const got = chooseCard(file, { type, words, danger }).card;
      assert.equal(got.id, GENERAL_CARD, words);
      for (const lang of ["en", "bn"] as CardLang[]) assert.ok(!got.do[lang].some((s) => TIGHT_BAND.test(s)), words);
    }
  });
});

describe("heavy bleeding: pressure steps only, the tight band kept back", () => {
  const bleed = card("severe-bleeding");
  const bandAt = bleed.do.en.findIndex((s) => TIGHT_BAND.test(s));

  it("shows only the pressure steps, never the tight band", () => {
    assert.ok(bandAt >= 0, "the card has a tight-band step");
    const shown = shownStepIndexes(bleed);
    assert.ok(!shown.includes(bandAt));
    assert.ok(shown.length >= 2);
    for (const i of shown) assert.match(bleed.do.en[i]!, /\bpress/i);
    for (const lang of ["en", "bn"] as CardLang[]) {
      const steps = fallbackSteps(bleed, lang);
      assert.ok(steps.length >= 2 && steps.length <= 3);
      assert.ok(!steps.some((x) => TIGHT_BAND.test(x)), lang);
    }
  });

  it("keeps the tight-band step, word for word, for behind 'if pressure doesn't stop it'", () => {
    assert.equal(heldBandStep(bleed, "en"), bleed.do.en[bandAt]);
    assert.equal(heldBandStep(bleed, "bn"), bleed.do.bn[bandAt]);
    assert.equal(heldBandStep(card("burn"), "en"), null);
    assert.equal(heldBandStep(card(GENERAL_CARD), "en"), null);
  });

  it("an LLM that picks the tight-band step, or writes one in, is refused or put back", () => {
    const n = bandAt + 1;
    const picksBand = JSON.stringify({ steps: [{ n: 1, text: bleed.do.en[0] }, { n, text: bleed.do.en[bandAt] }] });
    assert.equal(checkRewrite(bleed, "en", picksBand), null);
    const writesBand = JSON.stringify({ steps: [{ n: 1, text: "Press hard on the wound, then tie a tight band above it." }, { n: 2, text: bleed.do.en[1] }] });
    const out = checkRewrite(bleed, "en", writesBand);
    assert.ok(out);
    assert.equal(out.steps[0], bleed.do.en[0]);
    assert.ok(!out.steps.some((x) => TIGHT_BAND.test(x)));
    const bnBand = JSON.stringify({ steps: [{ n: 1, text: bleed.do.bn[0] }, { n: 2, text: "রক্তে ভিজে গেলে আরেকটি কাপড় দিন, ওপরে শক্ত করে বাঁধন দিন।" }] });
    const outBn = checkRewrite(bleed, "bn", bnBand);
    assert.ok(outBn);
    assert.ok(!outBn.steps.some((x) => TIGHT_BAND.test(x)));
  });

  it("the card for a heavy-bleeding case: pressure steps, and the band only in ifPressureFails", async () => {
    for (const llm of [fakeLlm(new Error("offline")), fakeLlm(JSON.stringify({ steps: [{ n: bandAt + 1, text: bleed.do.en[bandAt] }, { n: 1, text: bleed.do.en[0] }] }))]) {
      const out = await new FirstAid({ rewriters: [llm] }).forCase(input({ type: "injury", words: "deep cut, heavy bleeding", danger: { "injury.bleeding": true } }), "en");
      assert.equal(out.id, "severe-bleeding");
      assert.ok(!out.steps.some((x) => TIGHT_BAND.test(x)), out.steps.join(" | "));
      assert.equal(out.ifPressureFails, bleed.do.en[bandAt]);
    }
  });
});

describe("checkRewrite: the LLM may only reword the card", () => {
  const bleed = card("severe-bleeding");
  const general = card(GENERAL_CARD);

  it("takes 2 or 3 of the card's steps in its own order", () => {
    const reply = JSON.stringify({ steps: [{ n: 1, text: "Press hard on the wound with a clean cloth and keep pressing." }, { n: 2, text: bleed.do.en[1] }] });
    const out = checkRewrite(bleed, "en", reply);
    assert.ok(out);
    assert.equal(out.steps.length, 2);
    assert.equal(out.steps[0], "Press hard on the wound with a clean cloth and keep pressing.");
    assert.equal(out.replaced, 0);
  });

  it("reads JSON wrapped in a code fence", () => {
    const reply = "```json\n" + JSON.stringify({ steps: [{ n: 2, text: general.do.en[1] }, { n: 1, text: general.do.en[0] }] }) + "\n```";
    assert.deepEqual(checkRewrite(general, "en", reply)?.steps, [general.do.en[1], general.do.en[0]]);
  });

  it("refuses 1 or 4 steps, a step that is not on the card, a step twice, and no JSON", () => {
    const s = (ns: number[]) => JSON.stringify({ steps: ns.map((n) => ({ n, text: general.do.en[(n - 1) % 4] })) });
    assert.equal(checkRewrite(general, "en", s([1])), null);
    assert.equal(checkRewrite(general, "en", s([1, 2, 3, 4])), null);
    assert.equal(checkRewrite(general, "en", s([1, 9])), null);
    assert.equal(checkRewrite(general, "en", s([2, 2])), null);
    assert.equal(checkRewrite(general, "en", "Sorry, I can't help with that."), null);
  });

  it("a step that adds a tight band, a medicine or a number is shown as the card writes it", () => {
    const reply = JSON.stringify({
      steps: [
        { n: 1, text: "Make sure the place is safe, then tie a tight band above the wound." },
        { n: 2, text: "Check if they respond and give them aspirin." },
        { n: 3, text: "If they respond, keep them still for 30 minutes." },
      ],
    });
    const out = checkRewrite(general, "en", reply);
    assert.ok(out);
    assert.deepEqual(out.steps, general.do.en.slice(0, 3));
    assert.equal(out.replaced, 3);
    assert.ok(!out.steps.some((s) => TIGHT_BAND.test(s) || /aspirin/i.test(s)));
  });

  it("a Bangla step must be in Bangla script and keep to the card", () => {
    const bn = general.do.bn[0]!;
    assert.ok(stepStillOnCard(bn, bn, general, "bn"));
    assert.ok(!stepStillOnCard("Make sure the place is safe.", bn, general, "bn"));
    assert.ok(!stepStillOnCard("রোগীকে বরফ দিয়ে ঠান্ডা করুন এবং দুধ খাওয়ান।", bn, general, "bn"));
    assert.ok(!stepStillOnCard(bn, general.do.en[0]!, general, "en"));
  });
});

describe("FirstAid: the LLM, its checks and the fallback", () => {
  it("uses the LLM's checked steps, with the card's call-999 line and the disclaimer", async () => {
    const reply = JSON.stringify({ steps: [{ n: 2, text: card("burn").do.en[1] }, { n: 1, text: card("burn").do.en[0] }] });
    const fa = new FirstAid({ rewriters: [fakeLlm(reply)] });
    const out = await fa.forCase(input({ type: "burns" }), "en");
    assert.equal(out.id, "burn");
    assert.equal(out.wording, "ai");
    assert.deepEqual(out.steps, [card("burn").do.en[1], card("burn").do.en[0]]);
    assert.equal(out.call999, card("burn").call_999_if.en);
    assert.equal(out.disclaimer, file.disclaimer.en);
    assert.equal(out.reviewed, false);
    assert.ok(out.sources.length > 0);
  });

  it("LLMs fail, refuse or hang: the card's first Do steps as written, in the family's language", async () => {
    for (const llm of [fakeLlm(new Error("http_429")), fakeLlm("not json"), fakeLlm("hang")]) {
      const fa = new FirstAid({ rewriters: [llm], perLlmMs: 50, allMs: 200 });
      const out = await fa.forCase(input({ type: "stroke" }), "bn");
      assert.equal(out.id, "stroke");
      assert.equal(out.wording, "card");
      assert.deepEqual(out.steps, fallbackSteps(card("stroke"), "bn"));
      assert.deepEqual(out.steps, card("stroke").do.bn.slice(0, 3));
      assert.equal(out.call999, card("stroke").call_999_if.bn);
      assert.equal(out.disclaimer, file.disclaimer.bn);
    }
  });

  it("no LLM at all: the card as written", async () => {
    const out = await new FirstAid({ rewriters: [] }).forCase(input({ type: "dengue" }), "en");
    assert.equal(out.wording, "card");
    assert.deepEqual(out.steps, card("dengue-warning").do.en.slice(0, 3));
  });

  it("moves to the next LLM when one fails, and asks once per case and language", async () => {
    const reply = JSON.stringify({ steps: [{ n: 1, text: card("stroke").do.en[0] }, { n: 2, text: card("stroke").do.en[1] }] });
    const bad = fakeLlm(new Error("http_500"), "bad");
    const good = fakeLlm(reply, "good");
    const fa = new FirstAid({ rewriters: [bad, good] });
    const one = input({ type: "stroke", key: "same-case" });
    const [a, b] = await Promise.all([fa.forCase(one, "en"), fa.forCase(one, "en")]);
    assert.equal(a.wording, "ai");
    assert.deepEqual(a, b);
    assert.equal(bad.calls, 1);
    assert.equal(good.calls, 1);
    await fa.forCase(one, "bn");
    assert.equal(good.calls, 2);
  });

  it("an LLM can never bring the tight band to a snakebite case", async () => {
    const reply = JSON.stringify({ steps: [{ n: 1, text: "Tie a tight band (tourniquet) above the bite." }, { n: 2, text: "Make sure the place is safe." }] });
    const fa = new FirstAid({ rewriters: [fakeLlm(reply)] });
    const out = await fa.forCase(input({ type: "snakebite", words: "snake bite, bleeding", danger: { "snakebite.bleeding": true } }), "en");
    assert.equal(out.id, GENERAL_CARD);
    assert.ok(!out.steps.some((s) => TIGHT_BAND.test(s)), out.steps.join(" | "));
  });
});

describe("GET /cases/:code/first-aid", () => {
  const made: string[] = [];
  let restoreBeds: () => Promise<void> = async () => undefined;
  const app = createApp({
    prisma,
    limiter: new LoginLimiter(),
    cases: new CaseService(prisma),
    caseLimiter: new CaseLimiter({ perPhone: 1000, perIp: 1000 }),
    firstAid: new FirstAid({ rewriters: [fakeLlm(new Error("offline"))] }),
    firstAidEnabled: true,
  });
  const appOff = createApp({ prisma, limiter: new LoginLimiter(), cases: new CaseService(prisma), firstAidEnabled: false });
  before(async () => {
    restoreBeds = await keepBeds();
  });
  after(async () => {
    await prisma.case.deleteMany({ where: { code: { in: made } } });
    await restoreBeds();
    await prisma.$disconnect();
  });

  it("gives the case's card in English or Bangla; a snakebite case gets the general card", async () => {
    const res = await request(app)
      .post("/cases")
      .send({
        type: "snakebite", lang: "en", lat: 23.7667, lng: 90.4469, areaId: "aftabnagar", phone: "01009990031", consent: true,
        freeText: "Demo test: snake bite on the foot, bleeding",
        danger: { "snakebite.swelling": false, "snakebite.eyes": false, "snakebite.bleeding": true, "snakebite.breathing": false, "snakebite.sleepy": false },
      });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    made.push(res.body.code);

    const en = await request(app).get(`/cases/${res.body.code}/first-aid?lang=en`);
    assert.equal(en.status, 200);
    assert.equal(en.body.card.id, GENERAL_CARD);
    assert.deepEqual(en.body.card.steps, card(GENERAL_CARD).do.en.slice(0, 3));
    assert.ok(!en.body.card.steps.some((s: string) => TIGHT_BAND.test(s)));

    const bn = await request(app).get(`/cases/${res.body.code}/first-aid?lang=bn`);
    assert.equal(bn.status, 200);
    assert.equal(bn.body.card.call999, card(GENERAL_CARD).call_999_if.bn);
  });

  it("FIRST_AID_ENABLED off: no card, so Help shows its tip", async () => {
    const res = await request(appOff).get(`/cases/${made[0]!}/first-aid?lang=en`);
    assert.equal(res.status, 200);
    assert.equal(res.body.card, null);
  });

  it("404 for a wrong code, 400 for a language it doesn't have", async () => {
    assert.equal((await request(app).get("/cases/ZZZZZZZZ/first-aid")).status, 404);
    const code = made[0]!;
    assert.equal((await request(app).get(`/cases/${code}/first-aid?lang=fr`)).status, 400);
  });
});
