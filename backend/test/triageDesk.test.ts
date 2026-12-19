// What Obhoy Triage (the hospital desk) needs beyond the case flow: who is
// signed in, and asking the family for blood donors. Runs against the seeded
// demo database; every case is deleted and every bed count put back afterwards.
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import request from "supertest";
import { createApp } from "../src/app.js";
import { LoginLimiter } from "../src/auth/loginLimiter.js";
import { CaseService, pendingDonorAsk } from "../src/cases/service.js";
import { CaseLimiter } from "../src/cases/caseLimiter.js";
import type { Notifier } from "../src/notify.js";
import { ADMIN_PASSWORD, STAFF_PASSWORD, keepBeds, login, prisma } from "./helpers.js";

const sent: { to: string; event: string; payload: any }[] = [];
const notifier: Notifier = {
  toCase: (code, event, payload) => void sent.push({ to: `case:${code}`, event, payload }),
  toHospital: (id, event, payload) => void sent.push({ to: `hospital:${id}`, event, payload }),
  toRadar: (event, payload) => void sent.push({ to: "radar", event, payload }),
};
const service = new CaseService(prisma, { notifier });
const app = createApp({ prisma, limiter: new LoginLimiter(), cases: service, caseLimiter: new CaseLimiter({ perPhone: 1000, perIp: 1000 }) });

const made: string[] = [];
let restoreBeds: () => Promise<void> = async () => undefined;
const tokens = new Map<string, string>();
async function auth(hospitalId: string) {
  if (!tokens.has(hospitalId)) tokens.set(hospitalId, await login(app, `${hospitalId}@obhoy.test`, STAFF_PASSWORD));
  return { Authorization: `Bearer ${tokens.get(hospitalId)!}` };
}

/** A case from Aftabnagar; accepted by the first hospital asked. */
async function acceptedCase(extra: Record<string, unknown> = {}) {
  const res = await request(app)
    .post("/cases")
    .send({
      type: "other", lang: "en", lat: 23.7667, lng: 90.4469, areaId: "aftabnagar", phone: "01009990003", consent: true,
      danger: { "other.unconscious": false, "other.bleeding": false, "other.severe": false },
      ...extra,
    });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  made.push(res.body.code);
  const c = await prisma.case.findUniqueOrThrow({ where: { code: res.body.code } });
  const [q, other] = await prisma.hospitalRequest.findMany({ where: { caseId: c.id }, orderBy: { rank: "asc" } });
  const ok = await request(app).post(`/triage/requests/${q!.id}/accept`).set(await auth(q!.hospitalId)).send({ doctorName: "Dr. Test" });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  return { code: res.body.code as string, caseId: c.id, q: q!, other: other! };
}

before(async () => {
  restoreBeds = await keepBeds();
});
after(async () => {
  await prisma.case.deleteMany({ where: { code: { in: made } } });
  await restoreBeds();
  await prisma.$disconnect();
});

describe("GET /triage/me", () => {
  it("names the signed-in desk's hospital", async () => {
    const res = await request(app).get("/triage/me").set(await auth("merul"));
    assert.equal(res.status, 200);
    assert.equal(res.body.role, "HOSPITAL_STAFF");
    assert.equal(res.body.hospital.id, "merul");
    assert.ok(res.body.hospital.nameEn && res.body.hospital.nameBn);
    // The desk's map puts the hospital on it.
    assert.equal(typeof res.body.hospital.lat, "number");
    assert.equal(typeof res.body.hospital.lng, "number");
  });

  it("needs a sign-in, and gives admin no hospital", async () => {
    assert.equal((await request(app).get("/triage/me")).status, 401);
    const token = await login(app, "radar@obhoy.test", ADMIN_PASSWORD);
    const res = await request(app).get("/triage/me").set({ Authorization: `Bearer ${token}` });
    assert.equal(res.status, 200);
    assert.equal(res.body.role, "ADMIN");
    assert.equal(res.body.hospital, null);
  });
});

describe("asking the family for blood", () => {
  it("logs the ask, tells the family live and shows it on the desk", async () => {
    const { code, q } = await acceptedCase({ danger: { "other.unconscious": false, "other.bleeding": true, "other.severe": false }, bloodGroup: "B+" });
    sent.length = 0;
    const res = await request(app).post(`/triage/requests/${q.id}/blood`).set(await auth(q.hospitalId)).send({ bags: 2 });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.group, "B+");
    assert.equal(res.body.bags, 2);

    const toFamily = sent.find((s) => s.to === `case:${code}` && s.event === "case:status");
    const ask = toFamily?.payload.timeline.find((e: any) => e.kind === "blood_requested");
    assert.deepEqual({ ...ask.data }, { hospitalId: q.hospitalId, group: "B+", bags: 2 });
    assert.ok(sent.some((s) => s.to === `hospital:${q.hospitalId}` && s.event === "request:changed"));

    const desk = await request(app).get(`/triage/requests/${q.id}`).set(await auth(q.hospitalId));
    assert.equal(desk.body.bloodRequests.length, 1);
    assert.equal(desk.body.bloodRequests[0].group, "B+");
  });

  it("needs a group when the family didn't know it, and takes the desk's group", async () => {
    const { q } = await acceptedCase({ danger: { "other.unconscious": false, "other.bleeding": true, "other.severe": false }, bloodGroup: "unknown" });
    const a = await auth(q.hospitalId);
    const none = await request(app).post(`/triage/requests/${q.id}/blood`).set(a).send({ bags: 1 });
    assert.equal(none.status, 400);
    assert.equal(none.body.reason, "group_needed");
    const ok = await request(app).post(`/triage/requests/${q.id}/blood`).set(a).send({ bags: 1, group: "O-" });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.group, "O-");
  });

  it("still works after the patient arrives", async () => {
    const { q } = await acceptedCase({ bloodGroup: "A+" });
    const a = await auth(q.hospitalId);
    assert.equal((await request(app).post(`/triage/requests/${q.id}/arrived`).set(a)).status, 200);
    const res = await request(app).post(`/triage/requests/${q.id}/blood`).set(a).send({ bags: 3, group: "A+" });
    assert.equal(res.status, 200);
  });

  it("is refused to a hospital that didn't take the patient, and to another hospital's desk", async () => {
    const { q, other } = await acceptedCase({ bloodGroup: "A+" });
    const withdrawn = await request(app).post(`/triage/requests/${other.id}/blood`).set(await auth(other.hospitalId)).send({ bags: 1, group: "A+" });
    assert.equal(withdrawn.status, 409);
    const stranger = await request(app).post(`/triage/requests/${q.id}/blood`).set(await auth(other.hospitalId)).send({ bags: 1, group: "A+" });
    assert.equal(stranger.status, 403);
  });

  it("checks the number of bags and the group", async () => {
    const { q } = await acceptedCase({ bloodGroup: "A+" });
    const a = await auth(q.hospitalId);
    for (const body of [{ bags: 0 }, { bags: 11 }, { bags: 1.5 }, { bags: 1, group: "C+" }]) {
      assert.equal((await request(app).post(`/triage/requests/${q.id}/blood`).set(a).send(body)).status, 400, JSON.stringify(body));
    }
  });
});

describe("the family answers a donor ask", () => {
  it("does not send the same ask twice while the family hasn't answered", async () => {
    const { q } = await acceptedCase({ bloodGroup: "B+" });
    const a = await auth(q.hospitalId);
    assert.equal((await request(app).post(`/triage/requests/${q.id}/blood`).set(a).send({ bags: 1, group: "B+" })).status, 200);
    const again = await request(app).post(`/triage/requests/${q.id}/blood`).set(a).send({ bags: 1, group: "B+" });
    assert.equal(again.status, 409);
    assert.equal(again.body.reason, "ask_waiting");
  });

  it("saves the answer, tells the desk live, shows it on the ask, and lets the desk ask again", async () => {
    const { code, q } = await acceptedCase({ bloodGroup: "B+" });
    const a = await auth(q.hospitalId);
    assert.equal((await request(app).post(`/triage/requests/${q.id}/blood`).set(a).send({ bags: 2, group: "B+" })).status, 200);
    sent.length = 0;
    const res = await request(app).post(`/cases/${code}/donors`).send({ answer: "coming" });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.answer, "coming");
    assert.ok(sent.some((s) => s.to === `hospital:${q.hospitalId}` && s.event === "request:changed"));
    const desk = await request(app).get(`/triage/requests/${q.id}`).set(a);
    assert.equal(desk.body.bloodRequests[0].reply.answer, "coming");
    // Answered: one answer per ask, and the desk may ask again.
    assert.equal((await request(app).post(`/cases/${code}/donors`).send({ answer: "none" })).status, 409);
    assert.equal((await request(app).post(`/triage/requests/${q.id}/blood`).set(a).send({ bags: 1, group: "B+" })).status, 200);
    const twice = await request(app).get(`/triage/requests/${q.id}`).set(a);
    assert.equal(twice.body.bloodRequests.length, 2);
    assert.equal(twice.body.bloodRequests.find((b: any) => b.bags === 1).reply, null);
  });

  it("refuses an answer with no ask, and a bad answer", async () => {
    const { code, q } = await acceptedCase({ bloodGroup: "A+" });
    const none = await request(app).post(`/cases/${code}/donors`).send({ answer: "coming" });
    assert.equal(none.status, 409);
    assert.equal(none.body.reason, "no_ask");
    await request(app).post(`/triage/requests/${q.id}/blood`).set(await auth(q.hospitalId)).send({ bags: 1, group: "B+" });
    assert.equal((await request(app).post(`/cases/${code}/donors`).send({ answer: "maybe" })).status, 400);
  });
});

describe("pendingDonorAsk", () => {
  it("lets the desk ask again after 30 minutes with no answer", () => {
    const t = new Date("2026-12-19T10:00:00Z");
    const ev = [{ at: t, kind: "blood_requested", data: { hospitalId: "merul" } }];
    assert.equal(pendingDonorAsk(ev, new Date(t.getTime() + 29 * 60_000))?.hospitalId, "merul");
    assert.equal(pendingDonorAsk(ev, new Date(t.getTime() + 30 * 60_000)), null);
    assert.equal(pendingDonorAsk([...ev, { at: t, kind: "blood_donor_reply", data: {} }]), null);
  });
});

describe("GET /triage/requests times", () => {
  it("gives serverTime and every request's sentAt and deadline as valid dates", async () => {
    const { q } = await acceptedCase();
    const res = await request(app).get("/triage/requests").set(await auth(q.hospitalId));
    assert.equal(res.status, 200);
    // The desk's "min ago" and countdowns are worked out from these.
    assert.ok(Number.isFinite(Date.parse(res.body.serverTime)), `serverTime: ${res.body.serverTime}`);
    assert.ok(Math.abs(Date.parse(res.body.serverTime) - Date.now()) < 60_000);
    assert.ok(res.body.requests.length > 0);
    for (const r of res.body.requests) {
      assert.ok(Number.isFinite(Date.parse(r.sentAt)), `sentAt: ${r.sentAt}`);
      assert.ok(Number.isFinite(Date.parse(r.deadline)), `deadline: ${r.deadline}`);
    }
  });
});

describe("GET /triage/desk", () => {
  it("gives the desk's own beds, doctors, equipment, blood, prices and today's accepted cases", async () => {
    const { q } = await acceptedCase();
    const res = await request(app).get("/triage/desk").set(await auth(q.hospitalId));
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.id, q.hospitalId);
    assert.ok(Array.isArray(res.body.units) && res.body.units.length > 0);
    for (const u of res.body.units) assert.ok(u.freeBeds <= u.totalBeds && u.freeBeds >= 0, JSON.stringify(u));
    assert.ok(Array.isArray(res.body.specialists) && Array.isArray(res.body.equipment) && Array.isArray(res.body.prices));
    for (const b of res.body.blood) {
      assert.match(b.group, /^(A|B|AB|O)[+-]$/);
      assert.ok(["None", "Limited", "Available"].includes(b.label));
    }
    assert.equal(typeof res.body.antivenomVials, "number");
    assert.ok(res.body.acceptedToday >= 1);
    assert.equal(typeof res.body.avgAnswerSeconds, "number");
    assert.ok(res.body.avgAnswerSeconds >= 0);
  });

  it("is only for a hospital desk", async () => {
    assert.equal((await request(app).get("/triage/desk")).status, 401);
    const token = await login(app, "radar@obhoy.test", ADMIN_PASSWORD);
    assert.equal((await request(app).get("/triage/desk").set({ Authorization: `Bearer ${token}` })).status, 403);
  });
});

describe("what a desk case needs", () => {
  it("lists the type's needs, and the blood group when bleeding", async () => {
    const { q } = await acceptedCase({ danger: { "other.unconscious": false, "other.bleeding": true, "other.severe": false }, bloodGroup: "AB+" });
    const res = await request(app).get(`/triage/requests/${q.id}`).set(await auth(q.hospitalId));
    assert.equal(res.status, 200);
    const needs = res.body.case.needs;
    assert.deepEqual(needs.specialists, ["emergency_physician"]);
    assert.deepEqual(needs.units, ["emergency"]);
    assert.equal(needs.antivenom, false);
    assert.equal(needs.blood, "AB+");
  });
});
