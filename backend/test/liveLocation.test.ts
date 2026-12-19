// The phone's live GPS point while a case is open: only the latest point is
// kept, it goes to the family's room and to the hospital that took the
// patient, the place the family set never changes, and nothing is taken once
// the case closes. Runs against the seeded demo database with a clock the
// tests move; every case is deleted and every bed count put back afterwards.
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";
import request from "supertest";
import { createApp } from "../src/app.js";
import { LoginLimiter } from "../src/auth/loginLimiter.js";
import { CaseService, LIVE_EVENT, livePoint } from "../src/cases/service.js";
import { CaseLimiter } from "../src/cases/caseLimiter.js";
import type { Notifier } from "../src/notify.js";
import { STAFF_PASSWORD, keepBeds, login, prisma } from "./helpers.js";

let clock = new Date();
const seconds = (s: number) => (clock = new Date(clock.getTime() + s * 1000));
const sent: { to: string; event: string; payload: any }[] = [];
const notifier: Notifier = {
  toCase: (code, event, payload) => void sent.push({ to: `case:${code}`, event, payload }),
  toHospital: (id, event, payload) => void sent.push({ to: `hospital:${id}`, event, payload }),
  toRadar: (event, payload) => void sent.push({ to: "radar", event, payload }),
};
const service = new CaseService(prisma, { notifier, now: () => clock });
const app = createApp({ prisma, limiter: new LoginLimiter(), cases: service, caseLimiter: new CaseLimiter({ perPhone: 1000, perIp: 1000 }) });

const made: string[] = [];
let restoreBeds: () => Promise<void> = async () => undefined;
const tokens = new Map<string, string>();
async function auth(hospitalId: string) {
  if (!tokens.has(hospitalId)) tokens.set(hospitalId, await login(app, `${hospitalId}@obhoy.test`, STAFF_PASSWORD));
  return { Authorization: `Bearer ${tokens.get(hospitalId)!}` };
}

async function askingCase() {
  const res = await request(app)
    .post("/cases")
    .send({
      type: "other", lang: "en", lat: 23.7667, lng: 90.4469, areaId: "aftabnagar", phone: "01009990006", consent: true,
      danger: { "other.unconscious": false, "other.bleeding": false, "other.severe": false },
    });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  made.push(res.body.code);
  const c = await prisma.case.findUniqueOrThrow({ where: { code: res.body.code } });
  const qs = await prisma.hospitalRequest.findMany({ where: { caseId: c.id }, orderBy: { rank: "asc" } });
  return { code: res.body.code as string, caseId: c.id, q: qs[0]!, other: qs[1]! };
}
const send = (code: string, body: unknown) => request(app).post(`/cases/${code}/location`).send(body as object);

before(async () => {
  restoreBeds = await keepBeds();
});
beforeEach(() => {
  clock = new Date();
  sent.length = 0;
});
after(async () => {
  await prisma.case.deleteMany({ where: { code: { in: made } } });
  await restoreBeds();
  await prisma.$disconnect();
});

describe("livePoint", () => {
  it("is the newest live row, in any order, and null without one", () => {
    const a = new Date("2026-12-19T10:00:00Z");
    const b = new Date("2026-12-19T10:00:10Z");
    assert.equal(livePoint([]), null);
    assert.deepEqual(
      livePoint([
        { at: b, kind: LIVE_EVENT, data: { lat: 23.8, lng: 90.4 } },
        { at: a, kind: LIVE_EVENT, data: { lat: 23.7, lng: 90.3 } },
        { at: b, kind: "desk_changed", data: {} },
      ]),
      { lat: 23.8, lng: 90.4, at: b },
    );
    assert.equal(livePoint([{ at: a, kind: LIVE_EVENT, data: { lat: "x" } }]), null);
  });
});

describe("POST /cases/:code/location", () => {
  it("keeps only the latest point, sends it to the family, and never moves the place they set", async () => {
    const { code, caseId, q } = await askingCase();
    sent.length = 0;
    const one = await send(code, { lat: 23.77, lng: 90.45, accuracy: 12.4 });
    assert.equal(one.status, 200, JSON.stringify(one.body));
    assert.equal(one.body.saved, true);
    const toFamily = sent.find((m) => m.to === `case:${code}` && m.event === "case:location");
    assert.deepEqual([toFamily?.payload.lat, toFamily?.payload.lng], [23.77, 90.45]);
    // Nobody has taken the patient yet: no desk gets the point.
    assert.ok(!sent.some((m) => m.to.startsWith("hospital:") && m.event === "case:location"));

    // Sooner than 4 seconds: dropped.
    seconds(2);
    assert.equal((await send(code, { lat: 23.78, lng: 90.46 })).body.saved, false);

    // 10 seconds on: the same row is overwritten.
    seconds(10);
    assert.equal((await send(code, { lat: 23.79, lng: 90.47 })).body.saved, true);
    const rows = await prisma.caseEvent.findMany({ where: { caseId, kind: LIVE_EVENT } });
    assert.equal(rows.length, 1);
    assert.deepEqual([(rows[0]!.data as any).lat, (rows[0]!.data as any).lng], [23.79, 90.47]);

    const s = (await request(app).get(`/cases/${code}`)).body;
    assert.deepEqual([s.live.lat, s.live.lng], [23.79, 90.47]);
    assert.deepEqual([s.lat, s.lng], [23.7667, 90.4469], "the place they set stays");
    assert.ok(!s.timeline.some((e: any) => e.kind === LIVE_EVENT), "the family's timeline isn't filled with points");
    const c = await prisma.case.findUniqueOrThrow({ where: { id: caseId } });
    assert.deepEqual([c.lat, c.lng], [23.7667, 90.4469]);

    // A desk still asked doesn't see the moving point.
    const desk = await request(app).get(`/triage/requests/${q.id}`).set(await auth(q.hospitalId));
    assert.equal(desk.body.case.live, null);
  });

  it("goes to the hospital that took the patient, and only its desk shows the moving dot", async () => {
    const { code, caseId, q, other } = await askingCase();
    const ok = await request(app).post(`/triage/requests/${q.id}/accept`).set(await auth(q.hospitalId)).send({ doctorName: "Dr. Test" });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    sent.length = 0;
    assert.equal((await send(code, { lat: 23.771, lng: 90.441 })).body.saved, true);
    const toDesk = sent.filter((m) => m.event === "case:location" && m.to.startsWith("hospital:"));
    assert.deepEqual(toDesk.map((m) => m.to), [`hospital:${q.hospitalId}`]);
    assert.equal(toDesk[0]!.payload.caseId, caseId);

    const mine = await request(app).get(`/triage/requests/${q.id}`).set(await auth(q.hospitalId));
    assert.deepEqual([mine.body.case.live.lat, mine.body.case.live.lng], [23.771, 90.441]);
    const theirs = await request(app).get(`/triage/requests/${other.id}`).set(await auth(other.hospitalId));
    assert.equal(theirs.body.case.live, null);
  });

  it("stops once the case is closed: refused, and the status shows no point", async () => {
    const { code, q } = await askingCase();
    const a = await auth(q.hospitalId);
    assert.equal((await request(app).post(`/triage/requests/${q.id}/accept`).set(a).send({ doctorName: "Dr. Test" })).status, 200);
    assert.equal((await send(code, { lat: 23.771, lng: 90.441 })).body.saved, true);
    assert.equal((await request(app).post(`/triage/requests/${q.id}/arrived`).set(a).send({})).status, 200);
    seconds(10);
    const res = await send(code, { lat: 23.772, lng: 90.442 });
    assert.equal(res.status, 409);
    assert.equal(res.body.reason, "closed");
    assert.equal((await request(app).get(`/cases/${code}`)).body.live, null);
  });

  it("refuses a point outside Bangladesh, a missing field and a wrong code", async () => {
    const { code } = await askingCase();
    assert.equal((await send(code, { lat: 51.5, lng: -0.12 })).status, 400);
    assert.equal((await send(code, { lat: 23.7 })).status, 400);
    assert.equal((await send(code, { lat: 23.7, lng: 90.4, accuracy: -1 })).status, 400);
    assert.equal((await send("AAAAAAAAAAAAAAAA", { lat: 23.7, lng: 90.4 })).status, 404);
  });
});
