// The AI and desk safety round: the level rules around the AI, the right-now
// question after a danger word, the desk's "Check" tag, and a nurse changing
// a case's level and type. Runs against the seeded demo database; every case
// is deleted and every bed count put back afterwards.
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import request from "supertest";
import { Classifier } from "../src/ai/classify.js";
import { providersFromEnv } from "../src/ai/providers.js";
import { createApp } from "../src/app.js";
import { LoginLimiter } from "../src/auth/loginLimiter.js";
import { CaseService } from "../src/cases/service.js";
import { CaseLimiter } from "../src/cases/caseLimiter.js";
import { DANGER_NOW, checkReasons, raiseForAi } from "../src/lib/catalog.js";
import type { Notifier } from "../src/notify.js";
import { ADMIN_PASSWORD, STAFF_PASSWORD, keepBeds, login, prisma } from "./helpers.js";

const sent: { to: string; event: string; payload: any }[] = [];
const notifier: Notifier = {
  toCase: (code, event, payload) => void sent.push({ to: `case:${code}`, event, payload }),
  toHospital: (id, event, payload) => void sent.push({ to: `hospital:${id}`, event, payload }),
  toRadar: (event, payload) => void sent.push({ to: "radar", event, payload }),
};

/** A fake Groq that reads every text as routine "other": a danger word then clashes with it. */
const routineAi = new Classifier(
  providersFromEnv({ GROQ_API_KEY: "test-groq", OBHOY_AI_URL: "" }, (async () =>
    new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ type: "other", urgency: "routine", why_en: "Sounds minor.", why_bn: "ছোট সমস্যা মনে হচ্ছে।" }) } }] }), {
      status: 200,
    })) as typeof fetch),
  { log: () => {} },
);
const service = new CaseService(prisma, { notifier, classifier: routineAi });
const app = createApp({ prisma, limiter: new LoginLimiter(), cases: service, caseLimiter: new CaseLimiter({ perPhone: 1000, perIp: 1000 }) });
// No AI at all (as in the other tests): every text is "not sure".
const plainApp = createApp({ prisma, limiter: new LoginLimiter(), caseLimiter: new CaseLimiter({ perPhone: 1000, perIp: 1000 }) });

const made: string[] = [];
let restoreBeds: () => Promise<void> = async () => undefined;
const tokens = new Map<string, string>();
async function auth(email: string, password = STAFF_PASSWORD) {
  if (!tokens.has(email)) tokens.set(email, await login(app, email, password));
  return { Authorization: `Bearer ${tokens.get(email)!}` };
}
const desk = (hospitalId: string) => auth(`${hospitalId}@obhoy.test`);

const AFTABNAGAR = { lang: "en", lat: 23.7667, lng: 90.4469, areaId: "aftabnagar", phone: "01009990004", consent: true };
const DENGUE_NO = { "dengue.belly": false, "dengue.bleeding": false, "dengue.shock": false, "dengue.urine": false };

async function send(a: ReturnType<typeof createApp>, body: Record<string, unknown>) {
  const res = await request(a).post("/cases").send({ ...AFTABNAGAR, ...body });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  made.push(res.body.code);
  const c = await prisma.case.findUniqueOrThrow({ where: { code: res.body.code } });
  const [q] = await prisma.hospitalRequest.findMany({ where: { caseId: c.id }, orderBy: { rank: "asc" } });
  return { code: res.body.code as string, caseId: c.id, level: res.body.level as string, q: q! };
}

before(async () => {
  restoreBeds = await keepBeds();
});
after(async () => {
  await prisma.case.deleteMany({ where: { code: { in: made } } });
  await restoreBeds();
  await prisma.$disconnect();
});

describe("the level around the AI", () => {
  it("an unsure or missing AI reading is Serious (amber) at least; a sure routine 'other' stays Stable", () => {
    const routine = { type: "dengue" as const, modelUrgency: "routine", source: "groq" };
    assert.equal(raiseForAi("green", routine, { type: "dengue", hadText: true }), "green", "a sure, routine reading stays green");
    assert.equal(raiseForAi("green", { ...routine, modelUrgency: "unsure", source: "none", type: null }, { type: "dengue", hadText: true }), "amber");
    assert.equal(raiseForAi("green", null, { type: "dengue", hadText: true }), "amber", "words no AI has read yet");
    assert.equal(raiseForAi("green", null, { type: "dengue", hadText: false }), "green", "a tile alone: the AI was never asked");
    assert.equal(raiseForAi("green", { ...routine, type: "other" }, { type: "other", hadText: true }), "green", "a sure routine 'other' stays Stable");
    assert.equal(raiseForAi("green", { ...routine, type: "other", modelUrgency: "general" }, { type: "other", hadText: true }), "green");
    assert.equal(raiseForAi("green", null, { type: "other", hadText: true }), "amber", "'other' that no AI read");
    assert.equal(raiseForAi("green", { ...routine, modelUrgency: "urgent" }, { type: "dengue", hadText: true }), "amber");
  });

  it("every AI failing is never a blanket Critical: the word model's reading, else Serious", () => {
    const wordModel = { type: "dengue" as const, modelUrgency: "routine", source: "obhoy-ai" };
    assert.equal(raiseForAi("green", wordModel, { type: "dengue", hadText: true }), "green");
    assert.equal(raiseForAi("green", { type: null, modelUrgency: "unsure", source: "none" }, { type: "dengue", hadText: true }), "amber");
    assert.equal(raiseForAi("green", { type: null, modelUrgency: "emergency", source: "none" }, { type: "dengue", hadText: true }), "amber", "the AI alone never makes red");
  });

  it("on Help screen 2: words no AI could read are amber; the tile alone with every answer no is green", async () => {
    const words = await request(plainApp).post("/cases/assess").send({ type: "dengue", lang: "en", text: "jor 2 din", danger: DENGUE_NO });
    assert.equal(words.status, 200);
    assert.equal(words.body.level, "amber");
    const tile = await request(plainApp).post("/cases/assess").send({ type: "dengue", lang: "en", danger: DENGUE_NO });
    assert.equal(tile.body.level, "green");
  });
});

describe("the right-now question after a danger word", () => {
  it("names the danger to ask about, and a 'No' leaves the level to the answers and the AI", async () => {
    const asked = await request(plainApp).post("/cases/assess").send({ type: "dengue", lang: "en", text: "kal theke jor, abbu oggan", danger: DENGUE_NO });
    assert.deepEqual([asked.body.red, asked.body.level, asked.body.nowQuestion], [true, "red", "unconscious"]);
    const no = await request(plainApp)
      .post("/cases/assess")
      .send({ type: "dengue", lang: "en", text: "kal theke jor, abbu oggan", danger: { ...DENGUE_NO, [DANGER_NOW]: false } });
    assert.deepEqual([no.body.red, no.body.wordsDenied], [false, true]);
    assert.equal(no.body.level, "amber", "no AI read the words: Serious, not Stable");
  });

  it("a case sent with a 'No' keeps the answer and is not red", async () => {
    const { caseId, level } = await send(plainApp, { type: "dengue", freeText: "abbu oggan", danger: { ...DENGUE_NO, [DANGER_NOW]: false } });
    const c = await prisma.case.findUniqueOrThrow({ where: { id: caseId } });
    assert.equal(c.red, false);
    assert.equal(level, "amber");
    assert.equal((c.danger as Record<string, boolean>)[DANGER_NOW], false);
  });

  it("refuses a right-now answer only for questions of another type, as before", async () => {
    const res = await request(plainApp).post("/cases").send({ ...AFTABNAGAR, type: "dengue", danger: { "maternal.bleeding": true } });
    assert.equal(res.status, 400);
  });
});

describe("the desk's Check tag", () => {
  it("unsure: words no AI could read", async () => {
    const { q } = await send(plainApp, { type: "dengue", freeText: "jor 2 din", danger: DENGUE_NO });
    const res = await request(app).get(`/triage/requests/${q.id}`).set(await desk(q.hospitalId));
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.case.check, ["unsure"]);
    assert.equal(res.body.case.level, "amber");
  });

  it("other, and a danger word the AI called routine (both reasons kept)", async () => {
    const text = "abbu oggan hoye gese";
    // Screen 2 reads the words first; sending uses that cached reading.
    const a = await request(app).post("/cases/assess").send({ type: "other", lang: "en", text, danger: {} });
    assert.equal(a.body.ai.modelUrgency, "routine");
    const { q } = await send(app, { type: "other", freeText: text, danger: { "other.unconscious": false, "other.bleeding": false, "other.severe": false } });
    const res = await request(app).get(`/triage/requests/${q.id}`).set(await desk(q.hospitalId));
    assert.equal(res.body.case.level, "red", "the danger word keeps it Critical");
    assert.deepEqual(res.body.case.check, ["other", "clash"]);
    assert.equal(res.body.case.ai.why.en, "Sounds minor.", "the AI's own reason is there");
    assert.equal(res.body.case.ai.raisedBySafetyNet, true);
  });

  it("is worked out the same way everywhere", () => {
    const ai = { type: "heart" as const, modelUrgency: "routine", source: "groq" };
    assert.deepEqual(checkReasons({ type: "heart", freeText: "buke betha ghamche", danger: {}, ai }), ["clash"]);
    assert.deepEqual(checkReasons({ type: "heart", freeText: "buke betha ghamche", danger: { [DANGER_NOW]: false }, ai }), [], "the family said no: no clash");
    assert.deepEqual(checkReasons({ type: "heart", freeText: null, danger: {}, ai: null }), [], "a tile alone: nothing to check");
  });
});

describe("a nurse changes the level and type", () => {
  it("saves who, what, why and when; the family, the desks and Radar hear at once; Check clears", async () => {
    const { code, caseId, q } = await send(plainApp, { type: "dengue", freeText: "jor 2 din", danger: DENGUE_NO });
    sent.length = 0;
    const res = await request(app)
      .post(`/triage/requests/${q.id}/change`)
      .set(await desk(q.hospitalId))
      .send({ level: "red", type: "stroke", reason: "Called the family: face drooping" });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual([res.body.level, res.body.type, res.body.from], ["red", "stroke", { level: "amber", type: "dengue" }]);

    const c = await prisma.case.findUniqueOrThrow({ where: { id: caseId } });
    assert.deepEqual([c.level, c.type, c.red], ["red", "stroke", true]);
    const ev = await prisma.caseEvent.findFirstOrThrow({ where: { caseId, kind: "desk_changed" } });
    const staff = await prisma.user.findFirstOrThrow({ where: { email: `${q.hospitalId}@obhoy.test` } });
    assert.deepEqual(ev.data, {
      hospitalId: q.hospitalId,
      by: staff.id,
      from: { level: "amber", type: "dengue" },
      to: { level: "red", type: "stroke" },
      reason: "Called the family: face drooping",
    });
    assert.ok(Math.abs(ev.at.getTime() - Date.now()) < 60_000);

    const family = sent.find((s) => s.to === `case:${code}` && s.event === "case:status");
    assert.deepEqual([family?.payload.level, family?.payload.type, family?.payload.call999], ["red", "stroke", true]);
    const line = family!.payload.timeline.find((e: { kind: string }) => e.kind === "desk_changed");
    assert.deepEqual(line.data, { from: { level: "amber", type: "dengue" }, to: { level: "red", type: "stroke" } }, "never the staff member or their note");
    assert.ok(sent.some((s) => s.to === "radar" && s.event === "case:changed"));
    assert.ok(sent.some((s) => s.to === `hospital:${q.hospitalId}` && s.event === "request:changed"));

    const row = await request(app).get(`/triage/requests/${q.id}`).set(await desk(q.hospitalId));
    assert.deepEqual(row.body.case.check, [], "a nurse has looked: no Check");
    assert.equal(row.body.case.deskChange.reason, "Called the family: face drooping");
    assert.equal(row.body.case.deskChange.here, true);
    assert.equal(row.body.case.deskChange.by, undefined);
  });

  it("refuses a planner, a hospital that wasn't asked, no change, and a bad level", async () => {
    const { q } = await send(plainApp, { type: "dengue", freeText: "jor", danger: DENGUE_NO });
    const body = { level: "green", type: "dengue", reason: "Seen by the desk" };
    const admin = await auth("radar@obhoy.test", ADMIN_PASSWORD);
    assert.equal((await request(app).post(`/triage/requests/${q.id}/change`).set(admin).send(body)).status, 403);
    const asked = new Set((await prisma.hospitalRequest.findMany({ where: { caseId: q.caseId } })).map((r) => r.hospitalId));
    const stranger = (await prisma.hospital.findMany({ where: { demo: false } })).find((h) => !asked.has(h.id))!;
    assert.equal((await request(app).post(`/triage/requests/${q.id}/change`).set(await desk(stranger.id)).send(body)).status, 403);
    const same = await request(app).post(`/triage/requests/${q.id}/change`).set(await desk(q.hospitalId)).send({ ...body, level: "amber" });
    assert.deepEqual([same.status, same.body.reason], [400, "unchanged"]);
    for (const bad of [{ ...body, level: "critical" }, { ...body, type: "flu" }, { ...body, reason: "x" }]) {
      assert.equal((await request(app).post(`/triage/requests/${q.id}/change`).set(await desk(q.hospitalId)).send(bad)).status, 400);
    }
  });

  it("refuses once this hospital forwarded the case", async () => {
    const { q } = await send(plainApp, { type: "dengue", freeText: "jor", danger: DENGUE_NO });
    const h = await desk(q.hospitalId);
    assert.equal((await request(app).post(`/triage/requests/${q.id}/redirect`).set(h).send({ reason: "No bed" })).status, 200);
    const res = await request(app).post(`/triage/requests/${q.id}/change`).set(h).send({ level: "red", type: "dengue", reason: "Worse now" });
    assert.deepEqual([res.status, res.body.reason], [409, "not_open"]);
  });
});

describe("'Something else' (other): Stable only on a sure minor reading with every question No", () => {
  const ALL_NO = { "other.unconscious": false, "other.bleeding": false, "other.severe": false };

  it("a sure routine reading, every question No: Stable, offered the helpline or clinic, and sent like any Stable case", async () => {
    const text = "mild headache since this morning, took one paracetamol";
    const a = await request(app).post("/cases/assess").send({ type: "other", lang: "en", text, danger: ALL_NO });
    assert.equal(a.status, 200);
    assert.equal(a.body.ai.modelUrgency, "routine");
    assert.equal(a.body.level, "green");
    assert.equal(a.body.calm, true, "the same calm screen as other Stable cases");
    const { level, caseId } = await send(app, { type: "other", tile: "other", freeText: text, danger: ALL_NO, askedForHospital: true });
    assert.equal(level, "green");
    const c = await prisma.case.findUniqueOrThrow({ where: { id: caseId }, select: { level: true, status: true } });
    assert.equal(c.level, "green");
    assert.equal(c.status, "asking", "hospitals are asked as for any Stable case");
  });

  it("an unsure or missing AI reading stays Serious", async () => {
    const a = await request(plainApp).post("/cases/assess").send({ type: "other", lang: "en", text: "something feels a bit off today", danger: ALL_NO });
    assert.equal(a.body.level, "amber");
  });

  it("a sure routine reading with a question unanswered stays Serious", async () => {
    const { "other.severe": _skip, ...twoNo } = ALL_NO;
    const a = await request(app).post("/cases/assess").send({ type: "other", lang: "en", text: "mild headache since this morning", danger: twoNo });
    assert.equal(a.body.level, "amber");
  });

  it("a danger word makes it Critical, whatever the AI says", async () => {
    const a = await request(app).post("/cases/assess").send({ type: "other", lang: "en", text: "my father is unconscious", danger: ALL_NO });
    assert.equal(a.body.red, true);
    assert.equal(a.body.level, "red");
  });
});
