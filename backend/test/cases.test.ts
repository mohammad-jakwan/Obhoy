import assert from "node:assert/strict";
import { after, describe, it } from "node:test";
import request from "supertest";
import { createApp } from "../src/app.js";
import { CaseLimiter } from "../src/cases/caseLimiter.js";
import { CaseService } from "../src/cases/service.js";
import { Classifier } from "../src/ai/classify.js";
import type { Provider } from "../src/ai/providers.js";
import { newApp, prisma, sampleCase } from "./helpers.js";

const app = newApp();
const made: string[] = [];

after(async () => {
  await prisma.case.deleteMany({ where: { code: { in: made } } });
  await prisma.$disconnect();
});

describe("family case status needs the right code", () => {
  it("creates a case without login and gives back a random code", async () => {
    const a = await request(app).post("/cases").send(sampleCase);
    const b = await request(app).post("/cases").send(sampleCase);
    assert.equal(a.status, 201);
    made.push(a.body.code, b.body.code);
    assert.match(a.body.code, /^[A-Za-z0-9_-]{16}$/);
    assert.notEqual(a.body.code, b.body.code);
    assert.equal(a.body.level, "red");
  });

  it("shows the status to the right code, without the phone number", async () => {
    const created = await request(app).post("/cases").send(sampleCase);
    made.push(created.body.code);
    const res = await request(app).get(`/cases/${created.body.code}`);
    assert.equal(res.status, 200);
    assert.equal(res.body.code, created.body.code);
    assert.equal(res.body.status, "asking");
    assert.equal(res.body.phone, undefined);
    assert.ok(!JSON.stringify(res.body).includes(sampleCase.phone));
  });

  it("refuses a wrong or made-up code", async () => {
    const created = await request(app).post("/cases").send(sampleCase);
    made.push(created.body.code);
    const code: string = created.body.code;
    const wrong = code.slice(0, -1) + (code.endsWith("A") ? "B" : "A");
    assert.equal((await request(app).get(`/cases/${wrong}`)).status, 404);
    assert.equal((await request(app).get("/cases/not-a-code")).status, 404);
  });

  it("needs the family's consent and danger answers for the chosen type", async () => {
    const { consent: _drop, ...noConsent } = sampleCase;
    assert.equal((await request(app).post("/cases").send(noConsent)).status, 400);
    assert.equal((await request(app).post("/cases").send({ ...sampleCase, danger: { "heart.pain": true } })).status, 400);
  });
});

describe("case limits", () => {
  /** Same as sampleCase but nothing answered yes, so not red. */
  const calm = { ...sampleCase, danger: { "maternal.bleeding": false, "maternal.faint": false }, phone: "01009990003" };
  const send = async (a: ReturnType<typeof newApp>, body: object) => {
    const res = await request(a).post("/cases").send(body);
    if (res.status === 201) made.push(res.body.code);
    return res;
  };

  it("takes 3 cases per phone an hour, then explains in both languages", async () => {
    const a = createApp({ prisma, caseLimiter: new CaseLimiter() });
    for (let i = 0; i < 3; i++) assert.equal((await send(a, calm)).status, 201);
    const res = await send(a, calm);
    assert.equal(res.status, 429);
    assert.equal(res.body.limit, "phone");
    assert.match(res.body.error, /phone number.*999/);
    assert.match(res.body.errorBn, /৯৯৯/);
    assert.ok(Number(res.headers["retry-after"]) > 0);
    // Another phone on the same IP still gets through.
    assert.equal((await send(a, { ...calm, phone: "01009990004" })).status, 201);
  });

  it("takes 10 cases per IP an hour", async () => {
    const a = createApp({ prisma, caseLimiter: new CaseLimiter({ perIp: 2 }) });
    const { phone: _p, ...noPhone } = calm;
    assert.equal((await send(a, noPhone)).status, 201);
    assert.equal((await send(a, noPhone)).status, 201);
    const res = await send(a, noPhone);
    assert.equal(res.status, 429);
    assert.equal(res.body.limit, "ip");
    assert.equal(new CaseLimiter()["limits"].perIp, 10);
  });

  it("doesn't count a case that wasn't saved", async () => {
    const a = createApp({ prisma, caseLimiter: new CaseLimiter() });
    const phone = "01009990005";
    for (let i = 0; i < 3; i++) assert.equal((await send(a, { ...calm, phone, areaId: "no-such-area" })).status, 400);
    assert.equal((await send(a, { ...calm, phone })).status, 201);
  });

  it("never refuses a case whose own words hold a danger word", async () => {
    const a = createApp({ prisma, caseLimiter: new CaseLimiter() });
    const phone = "01009990006";
    for (let i = 0; i < 3; i++) await send(a, { ...calm, phone });
    assert.equal((await send(a, { ...calm, phone, freeText: "abbu oggan hoy nai" })).status, 429, "a negated word is not red");
    const red = await send(a, { ...calm, phone, freeText: "abbu oggan" });
    assert.equal(red.status, 201);
    assert.equal(red.body.level, "red");
  });

  it("never refuses a red case", async () => {
    const a = createApp({ prisma, caseLimiter: new CaseLimiter() });
    for (let i = 0; i < 3; i++) await send(a, calm);
    assert.equal((await send(a, calm)).status, 429);
    const red = await send(a, { ...calm, danger: { "maternal.bleeding": true } });
    assert.equal(red.status, 201);
    assert.equal(red.body.level, "red");
  });
});

describe("assess before sending", () => {
  it("gives the tile's questions, and danger words make it red and bleeding", async () => {
    const res = await request(app).post("/cases/assess").send({ type: "injury", text: "bike accident, onek rokto porche" });
    assert.equal(res.status, 200);
    assert.equal(res.body.type, "injury");
    assert.equal(res.body.red, true);
    assert.equal(res.body.bleeding, true);
    assert.deepEqual(res.body.dangerWords.map((w: { group: string }) => w.group), ["heavy bleeding"]);
    assert.equal(res.body.questions.length, 4);
    // No AI in tests: "not sure" from the AI, raised to emergency by the danger word.
    assert.equal(res.body.ai.source, "none");
    assert.equal(res.body.ai.urgency, "emergency");
    assert.equal(res.body.ai.raisedBySafetyNet, true);
  });

  it("words alone default to 'other'; answering every question no is green", async () => {
    const res = await request(app)
      .post("/cases/assess")
      .send({ text: "small cut on my hand", danger: { "other.unconscious": false, "other.bleeding": false, "other.severe": false } });
    assert.equal(res.body.type, "other");
    assert.equal(res.body.typeSource, "default");
    assert.equal(res.body.level, "green");
  });

  it("lists the areas a family can pick", async () => {
    const res = await request(app).get("/places/areas");
    assert.equal(res.status, 200);
    assert.ok(res.body.areas.some((a: { id: string }) => a.id === "aftabnagar"));
  });
});

describe("the AI on screen 2 and on the case", () => {
  /** A fake provider: says "heart, emergency", and counts its calls. */
  function fakeAi() {
    const provider: Provider & { calls: number } = {
      name: "openrouter",
      calls: 0,
      async ask() {
        provider.calls++;
        return { type: "heart", urgency: "emergency", why: { en: "Chest pain with sweating.", bn: "বুকে ব্যথা, সাথে ঘাম।" }, model: "fake" };
      },
    };
    const app = createApp({ prisma, cases: new CaseService(prisma, { classifier: new Classifier([provider], { log: () => {} }) }) });
    return { app, provider };
  }

  it("words alone take the AI's type; the AI raises green to amber but never to red", async () => {
    const { app: a } = fakeAi();
    const res = await request(a)
      .post("/cases/assess")
      .send({ text: "buke chap, ghamche", lang: "bn", danger: { "heart.pain": false, "heart.spread": false, "heart.breath": false } });
    assert.equal(res.body.type, "heart");
    assert.equal(res.body.typeSource, "ai");
    assert.equal(res.body.ai.source, "openrouter");
    assert.equal(res.body.ai.urgency, "emergency");
    assert.equal(res.body.red, false, "the AI never decides red");
    assert.equal(res.body.level, "amber");
  });

  it("the family's tile wins over the AI's type", async () => {
    const { app: a } = fakeAi();
    const res = await request(a).post("/cases/assess").send({ type: "injury", text: "buke chap", lang: "en" });
    assert.equal(res.body.type, "injury");
    assert.equal(res.body.typeSource, "tile");
    assert.equal(res.body.ai.type, "heart");
  });

  it("one AI call per case: screen 2 and sending share the answer, which is saved on the case", async () => {
    const { app: a, provider } = fakeAi();
    const text = "abbur buke chap ar ghamche";
    await request(a).post("/cases/assess").send({ text, lang: "bn" });
    await request(a).post("/cases/assess").send({ text, lang: "bn", danger: { "heart.pain": true } });
    const sent = await request(a)
      .post("/cases")
      .send({ ...sampleCase, type: "heart", typeSource: "ai", danger: { "heart.pain": false, "heart.spread": false, "heart.breath": false }, bloodGroup: undefined, freeText: text, phone: "01009990007" });
    assert.equal(sent.status, 201, JSON.stringify(sent.body));
    made.push(sent.body.code);
    assert.equal(provider.calls, 1);
    const c = await prisma.case.findUniqueOrThrow({ where: { code: sent.body.code } });
    assert.equal(c.typeSource, "ai");
    assert.equal(c.urgency, "emergency");
    assert.equal(c.level, "amber");
    assert.equal((c.ai as { source: string }).source, "openrouter");
  });

  it("with no AI available, words alone stay 'other' and the screen still answers", async () => {
    const res = await request(app).post("/cases/assess").send({ text: "kichu ekta hoyeche", lang: "bn" });
    assert.equal(res.status, 200);
    assert.equal(res.body.type, "other");
    assert.equal(res.body.typeSource, "default");
    assert.equal(res.body.ai.urgency, "unsure");
  });
});
