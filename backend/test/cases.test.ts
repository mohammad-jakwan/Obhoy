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
    // The patient's own position, for the family's map.
    assert.equal(res.body.lat, sampleCase.lat);
    assert.equal(res.body.lng, sampleCase.lng);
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

describe("a resend (the same Send twice) is one case", () => {
  const calm = { ...sampleCase, danger: { "maternal.bleeding": false, "maternal.faint": false }, phone: "01009990005" };

  it("the same sendId gets the first case back: one case, hospitals asked once, not counted again", async () => {
    // One case per phone: a second count would be refused with 429.
    const a = createApp({ prisma, caseLimiter: new CaseLimiter({ perPhone: 1 }) });
    const sendId = `resend-${Date.now().toString(36)}`;
    const first = await request(a).post("/cases").send({ ...calm, sendId });
    assert.equal(first.status, 201, JSON.stringify(first.body));
    made.push(first.body.code);
    const again = await request(a).post("/cases").send({ ...calm, sendId });
    assert.equal(again.status, 200, JSON.stringify(again.body));
    assert.equal(again.body.code, first.body.code);
    assert.equal(again.body.again, true);

    const c = await prisma.case.findUniqueOrThrow({ where: { code: first.body.code }, include: { requests: true } });
    assert.equal(await prisma.caseEvent.count({ where: { kind: "created", data: { path: ["sendId"], equals: sendId } } }), 1);
    assert.equal(c.requests.length, new Set(c.requests.map((q) => q.hospitalId)).size);
    assert.equal(c.requests.filter((q) => q.round === 1).length, 3, "each desk asked once");
  });

  it("a new sendId, or none, is a new case", async () => {
    const a = createApp({ prisma, caseLimiter: new CaseLimiter({ perPhone: 1000, perIp: 1000 }) });
    const one = await request(a).post("/cases").send({ ...calm, sendId: `one-${Date.now().toString(36)}` });
    const two = await request(a).post("/cases").send({ ...calm, sendId: `two-${Date.now().toString(36)}` });
    const three = await request(a).post("/cases").send(calm);
    for (const r of [one, two, three]) {
      assert.equal(r.status, 201, JSON.stringify(r.body));
      made.push(r.body.code);
    }
    assert.equal(new Set([one.body.code, two.body.code, three.body.code]).size, 3);
  });

  it("refuses a malformed sendId", async () => {
    assert.equal((await request(app).post("/cases").send({ ...calm, sendId: "bad id!" })).status, 400);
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

  it("words alone default to 'other'; with every question no it is still amber, because no AI read the words", async () => {
    const res = await request(app)
      .post("/cases/assess")
      .send({ text: "small cut on my hand", danger: { "other.unconscious": false, "other.bleeding": false, "other.severe": false } });
    assert.equal(res.body.type, "other");
    assert.equal(res.body.typeSource, "default");
    assert.equal(res.body.level, "amber");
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
      // Chest pressure without sweating: no danger word, so the AI's "emergency" alone.
      .send({ text: "buke onek chap", lang: "bn", danger: { "heart.pain": false, "heart.spread": false, "heart.breath": false } });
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
    const text = "abbur buke onek chap";
    await request(a).post("/cases/assess").send({ text, lang: "bn" });
    await request(a).post("/cases/assess").send({ text, lang: "bn", danger: { "heart.pain": true } });
    const sent = await request(a)
      .post("/cases")
      .send({ ...sampleCase, type: "heart", danger: { "heart.pain": false, "heart.spread": false, "heart.breath": false }, bloodGroup: undefined, freeText: text, phone: "01009990007" });
    assert.equal(sent.status, 201, JSON.stringify(sent.body));
    made.push(sent.body.code);
    assert.equal(provider.calls, 1);
    const c = await prisma.case.findUniqueOrThrow({ where: { code: sent.body.code } });
    assert.equal(c.typeSource, "ai", "no tile, and the AI said heart");
    assert.equal(c.aiUrgency, "emergency", "the AI's own reading");
    assert.equal(c.level, "amber", "what the family and the desk act on");
    assert.equal((c.ai as { source: string }).source, "openrouter");
  });

  it("sending never calls the AI, and the server decides the type source", async () => {
    const { app: a, provider } = fakeAi();
    const base = { ...sampleCase, type: "heart", danger: { "heart.pain": false, "heart.spread": false, "heart.breath": false }, bloodGroup: undefined };
    // Words never read on screen 2: nothing cached, so no AI and no wait.
    const lied = await request(a).post("/cases").send({ ...base, freeText: "baba ar buke chap", typeSource: "ai", phone: "01009990008" });
    assert.equal(lied.status, 201, JSON.stringify(lied.body));
    made.push(lied.body.code);
    const tapped = await request(a).post("/cases").send({ ...base, tile: "heart", phone: "01009990009" });
    assert.equal(tapped.status, 201, JSON.stringify(tapped.body));
    made.push(tapped.body.code);
    assert.equal(provider.calls, 0);
    const [l, t] = await Promise.all([lied, tapped].map((r) => prisma.case.findUniqueOrThrow({ where: { code: r.body.code } })));
    assert.deepEqual([l!.typeSource, l!.aiUrgency, l!.ai], ["default", null, null], "the browser's claim is ignored");
    assert.equal(t!.typeSource, "tile");
  });

  it("red never waits: with redFirst a red case answers at once, and the AI line comes on the next ask", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const slow: Provider = {
      name: "openrouter",
      async ask() {
        await gate;
        return { type: "injury", urgency: "routine", why: { en: "A fall.", bn: "পড়ে গেছে।" }, model: "fake" };
      },
    };
    const a = createApp({ prisma, cases: new CaseService(prisma, { classifier: new Classifier([slow], { log: () => {} }) }) });
    const body = { type: "injury", text: "pore gese, onek rokto porche", lang: "bn", redFirst: true };
    const first = await request(a).post("/cases/assess").send(body);
    assert.equal(first.body.red, true);
    assert.equal(first.body.aiPending, true);
    assert.equal(first.body.ai, null);
    release();
    const second = await request(a).post("/cases/assess").send({ ...body, redFirst: false });
    assert.equal(second.body.aiPending, false);
    assert.equal(second.body.ai.source, "openrouter");
    assert.equal(second.body.ai.urgency, "emergency", "raised by the danger word");
    assert.equal(second.body.ai.modelUrgency, "routine", "what the model said");
  });

  it("over 20 a minute, screen 2 still answers without the AI", async () => {
    const provider: Provider & { calls: number } = {
      name: "openrouter",
      calls: 0,
      async ask() {
        provider.calls++;
        return { type: "heart", urgency: "urgent", why: { en: "Chest pain.", bn: "বুকে ব্যথা।" }, model: "fake" };
      },
    };
    const a = createApp({
      prisma,
      cases: new CaseService(prisma, { classifier: new Classifier([provider], { log: () => {} }) }),
      requestLimit: { windowMs: 60_000, limit: 2 },
    });
    for (const text of ["one", "two"]) await request(a).post("/cases/assess").send({ type: "stroke", text, lang: "en" });
    const res = await request(a).post("/cases/assess").send({ type: "stroke", text: "three", lang: "en" });
    assert.equal(res.status, 200);
    assert.equal(res.body.aiLimited, true);
    assert.equal(res.body.ai, null);
    assert.equal(res.body.type, "stroke", "the tile's type");
    assert.ok(res.body.questions.length > 0);
    assert.equal(provider.calls, 2);
  });

  it("over 20 sends a minute, a case is refused in both languages, but never a red one", async () => {
    const a = createApp({ prisma, caseLimiter: new CaseLimiter(), requestLimit: { windowMs: 60_000, limit: 1 } });
    const calm = { ...sampleCase, danger: { "maternal.bleeding": false, "maternal.faint": false }, bloodGroup: undefined };
    const ok = await request(a).post("/cases").send({ ...calm, phone: "01009990021" });
    assert.equal(ok.status, 201, JSON.stringify(ok.body));
    made.push(ok.body.code);
    const no = await request(a).post("/cases").send({ ...calm, phone: "01009990022" });
    assert.equal(no.status, 429);
    assert.match(no.body.error, /999/);
    assert.match(no.body.errorBn, /৯৯৯/);
    const red = await request(a).post("/cases").send({ ...sampleCase, phone: "01009990023" });
    assert.equal(red.status, 201);
    made.push(red.body.code);
  });

  it("with no AI available, words alone stay 'other' and the screen still answers", async () => {
    const res = await request(app).post("/cases/assess").send({ text: "kichu ekta hoyeche", lang: "bn" });
    assert.equal(res.status, 200);
    assert.equal(res.body.type, "other");
    assert.equal(res.body.typeSource, "default");
    assert.equal(res.body.ai.urgency, "unsure");
  });
});
