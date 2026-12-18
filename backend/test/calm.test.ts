// The calm-case step: when Help may say "This may not be an emergency" and
// offer the 16263 helpline or a clinic, the "Family asked for hospital" mark
// when the family goes on anyway, and Radar's count of calm cases sent to
// 16263 or a clinic. Runs against the seeded demo database; every case is
// deleted and every bed count put back afterwards.
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import request from "supertest";
import { Classifier } from "../src/ai/classify.js";
import { providersFromEnv } from "../src/ai/providers.js";
import { createApp } from "../src/app.js";
import { LoginLimiter } from "../src/auth/loginLimiter.js";
import { CaseLimiter } from "../src/cases/caseLimiter.js";
import { CaseService } from "../src/cases/service.js";
import { isCalm, type CalmInput } from "../src/lib/calm.js";
import { DANGER_NOW } from "../src/lib/catalog.js";
import type { Notifier } from "../src/notify.js";
import { ADMIN_PASSWORD, STAFF_PASSWORD, keepBeds, login, prisma } from "./helpers.js";

const sent: { to: string; event: string; payload: any }[] = [];
const notifier: Notifier = {
  toCase: (code, event, payload) => void sent.push({ to: `case:${code}`, event, payload }),
  toHospital: (id, event, payload) => void sent.push({ to: `hospital:${id}`, event, payload }),
  toRadar: (event, payload) => void sent.push({ to: "radar", event, payload }),
};

/** A fake Groq that answers every text with this urgency. */
function fakeAi(urgency: string, type = "dengue") {
  return new Classifier(
    providersFromEnv({ GROQ_API_KEY: "test-groq", OBHOY_AI_URL: "" }, (async () =>
      new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ type, urgency, why_en: "Test.", why_bn: "পরীক্ষা।" }) } }] }), {
        status: 200,
      })) as typeof fetch),
    { log: () => {} },
  );
}
const appWith = (classifier?: Classifier) =>
  createApp({
    prisma,
    limiter: new LoginLimiter(),
    cases: classifier ? new CaseService(prisma, { notifier, classifier }) : undefined,
    caseLimiter: new CaseLimiter({ perPhone: 1000, perIp: 1000 }),
  });
const routineApp = appWith(fakeAi("routine"));
const unsureApp = appWith(fakeAi("unsure"));
/** No AI at all, as when every AI fails: the words are read by none. */
const noAiApp = appWith();

const made: string[] = [];
let restoreBeds: () => Promise<void> = async () => undefined;
let calmTable = false;
const started = new Date();

const AFTABNAGAR = { lang: "en", lat: 23.7667, lng: 90.4469, areaId: "aftabnagar", phone: "01009990005", consent: true };
const DENGUE_NO = { "dengue.belly": false, "dengue.bleeding": false, "dengue.shock": false, "dengue.urine": false };

const assess = (a: ReturnType<typeof createApp>, body: Record<string, unknown>) =>
  request(a).post("/cases/assess").send({ lang: "en", ...body });

async function send(a: ReturnType<typeof createApp>, body: Record<string, unknown>) {
  const res = await request(a).post("/cases").send({ ...AFTABNAGAR, ...body });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  made.push(res.body.code);
  const c = await prisma.case.findUniqueOrThrow({ where: { code: res.body.code } });
  const [q] = await prisma.hospitalRequest.findMany({ where: { caseId: c.id }, orderBy: { rank: "asc" } });
  return { code: res.body.code as string, caseId: c.id, q: q! };
}

before(async () => {
  restoreBeds = await keepBeds();
  const [row] = await prisma.$queryRaw<{ t: string | null }[]>`SELECT to_regclass('public.calm_advice')::text AS t`;
  calmTable = !!row?.t;
});
after(async () => {
  await prisma.case.deleteMany({ where: { code: { in: made } } });
  if (calmTable) await prisma.calmAdvice.deleteMany({ where: { createdAt: { gte: started }, lang: "en", type: "dengue" } });
  await restoreBeds();
  await prisma.$disconnect();
});

describe("isCalm: when Help may say 'This may not be an emergency'", () => {
  const calm: CalmInput = { level: "green", red: false, yes: [], unanswered: [], dangerWords: [], ai: { source: "groq", modelUrgency: "routine" } };

  it("Stable, a sure AI, no danger word or yes answer: calm", () => {
    assert.equal(isCalm(calm), true);
    assert.equal(isCalm({ ...calm, ai: { source: "groq", modelUrgency: "general" } }), true, "a question, not an illness");
    assert.equal(isCalm({ ...calm, ai: { source: "cerebras", modelUrgency: "routine" } }), true);
  });
  it("never when the level is not Stable", () => {
    assert.equal(isCalm({ ...calm, level: "amber" }), false);
    assert.equal(isCalm({ ...calm, level: "red", red: true }), false);
  });
  it("never for an unsure AI, or one that called it urgent", () => {
    assert.equal(isCalm({ ...calm, ai: { source: "groq", modelUrgency: "unsure" } }), false);
    assert.equal(isCalm({ ...calm, ai: { source: "groq", modelUrgency: "urgent" } }), false);
    assert.equal(isCalm({ ...calm, ai: { source: "groq", modelUrgency: "emergency" } }), false);
  });
  it("never when every AI failed, the AI is still reading, or the rate limit stopped it", () => {
    assert.equal(isCalm({ ...calm, ai: { source: "none", modelUrgency: "unsure" } }), false);
    assert.equal(isCalm({ ...calm, ai: null }), false, "no AI reading at all (a tile alone, or not in yet)");
    assert.equal(isCalm({ ...calm, ai: { source: "obhoy-ai", modelUrgency: "routine" } }), false, "the word model alone is not confident enough");
    assert.equal(isCalm({ ...calm, aiPending: true }), false);
    assert.equal(isCalm({ ...calm, aiLimited: true }), false);
  });
  it("never after a danger word, even one the family said 'No' to, or a yes answer", () => {
    assert.equal(isCalm({ ...calm, dangerWords: [{ group: "snakebite" }] }), false);
    assert.equal(isCalm({ ...calm, yes: ["dengue.belly"] }), false);
  });
  it("never while a danger question is unanswered", () => {
    assert.equal(isCalm({ ...calm, unanswered: ["dengue.shock"] }), false);
  });
  it("never for a level a nurse changed", () => {
    assert.equal(isCalm({ ...calm, deskChanged: true }), false);
  });
});

describe("POST /cases/assess: the calm flag", () => {
  it("a sure routine reading with every danger answer No is calm", async () => {
    const res = await assess(routineApp, { type: "dengue", text: "jor 2 din", danger: DENGUE_NO });
    assert.equal(res.status, 200);
    assert.equal(res.body.level, "green");
    assert.equal(res.body.calm, true);
  });
  it("an unsure AI is not calm (and is Serious)", async () => {
    const res = await assess(unsureApp, { type: "dengue", text: "jor 2 din", danger: DENGUE_NO });
    assert.equal(res.body.calm, false);
    assert.equal(res.body.level, "amber");
  });
  it("words no AI could read are not calm", async () => {
    const res = await assess(noAiApp, { type: "dengue", text: "jor 2 din", danger: DENGUE_NO });
    assert.equal(res.body.calm, false);
  });
  it("a tile alone, with no words for an AI to read, is not calm", async () => {
    const res = await assess(routineApp, { type: "dengue", danger: DENGUE_NO });
    assert.equal(res.body.level, "green");
    assert.equal(res.body.calm, false);
  });
  it("a danger word is never calm, even after the family says No to the right-now question", async () => {
    const red = await assess(routineApp, { type: "snakebite", text: "sap kamorese", danger: {} });
    assert.equal(red.body.calm, false);
    const denied = await assess(routineApp, { type: "dengue", text: "jor 2 din, sap kamorese", danger: { ...DENGUE_NO, [DANGER_NOW]: false } });
    assert.equal(denied.body.wordsDenied, true);
    assert.equal(denied.body.calm, false);
  });
  it("not calm until every danger question is answered", async () => {
    const res = await assess(routineApp, { type: "dengue", text: "jor 2 din", danger: { "dengue.belly": false } });
    assert.equal(res.body.calm, false);
  });
  it("a yes to a danger question is never calm", async () => {
    const res = await assess(routineApp, { type: "dengue", text: "jor 2 din", danger: { ...DENGUE_NO, "dengue.belly": true } });
    assert.equal(res.body.level, "red");
    assert.equal(res.body.calm, false);
  });
});

describe("'Family asked for hospital'", () => {
  it("a calm case the family sends anyway is sent as today, marked on the timeline and the desk", async () => {
    const { code, caseId, q } = await send(routineApp, { type: "dengue", freeText: "jor 2 din", danger: DENGUE_NO, askedForHospital: true });
    assert.equal(q.status, "waiting", "asked hospitals exactly as before");
    const events = await prisma.caseEvent.findMany({ where: { caseId }, select: { kind: true } });
    assert.ok(events.some((e) => e.kind === "family_asked_hospital"));
    const staff = await login(routineApp, `${q.hospitalId}@obhoy.test`, STAFF_PASSWORD);
    const row = await request(routineApp).get(`/triage/requests/${q.id}`).set("Authorization", `Bearer ${staff}`);
    assert.equal(row.status, 200);
    assert.equal(row.body.case.askedForHospital, true);
    const family = await request(routineApp).get(`/cases/${code}`);
    assert.ok(family.body.timeline.some((e: { kind: string }) => e.kind === "family_asked_hospital"));
    assert.equal(family.body.calm, undefined, "the calm screen is never offered after sending");
  });
  it("other cases carry no mark", async () => {
    const { caseId, q } = await send(routineApp, { type: "dengue", freeText: "jor 2 din", danger: DENGUE_NO });
    assert.equal(await prisma.caseEvent.count({ where: { caseId, kind: "family_asked_hospital" } }), 0);
    const staff = await login(routineApp, `${q.hospitalId}@obhoy.test`, STAFF_PASSWORD);
    const row = await request(routineApp).get(`/triage/requests/${q.id}`).set("Authorization", `Bearer ${staff}`);
    assert.equal(row.body.case.askedForHospital, false);
  });
});

describe("POST /cases/calm: Radar's count of calm cases sent to 16263 or a clinic", () => {
  it("refuses a wrong choice", async () => {
    const res = await request(routineApp).post("/cases/calm").send({ choice: "pharmacy", type: "dengue", lang: "en" });
    assert.equal(res.status, 400);
  });
  it("counts a helpline and a clinic choice, by district, and Radar shows them apart", async () => {
    const admin = await login(routineApp, "radar@obhoy.test", ADMIN_PASSWORD);
    const before = await request(routineApp).get("/radar/overview").set("Authorization", `Bearer ${admin}`);
    assert.equal(before.status, 200);
    assert.equal(before.body.calm.available, calmTable);
    const helpline = await request(routineApp).post("/cases/calm").send({ choice: "helpline", type: "dengue", lang: "en", lat: 23.7667, lng: 90.4469 });
    const clinic = await request(routineApp).post("/cases/calm").send({ choice: "clinic", type: "dengue", lang: "en", areaId: "aftabnagar" });
    if (!calmTable) {
      // The calm_advice migration has not run yet: nothing breaks, nothing is counted.
      assert.equal(helpline.status, 503);
      assert.equal(helpline.body.reason, "calm_not_ready");
      assert.equal(clinic.status, 503);
      return;
    }
    assert.equal(helpline.status, 201);
    assert.equal(clinic.status, 201);
    assert.ok(sent.some((s) => s.to === "radar" && s.event === "calm:added"));
    const rows = await prisma.calmAdvice.findMany({ where: { createdAt: { gte: started }, lang: "en", type: "dengue" } });
    assert.ok(rows.every((r) => r.districtId === "dhaka"), "the nearest district, never the exact place");
    const now = await request(routineApp).get("/radar/overview").set("Authorization", `Bearer ${admin}`);
    assert.equal(now.body.calm.helpline7, before.body.calm.helpline7 + 1);
    assert.equal(now.body.calm.clinic7, before.body.calm.clinic7 + 1);
    assert.equal(now.body.calm.total7, before.body.calm.total7 + 2);
  });
});
