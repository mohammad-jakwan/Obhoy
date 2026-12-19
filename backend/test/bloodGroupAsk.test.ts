// A hospital asks the family for the patient's blood group: saved on the case,
// pushed live to the family's room, shown again after a reload, and the
// family's answer reaches the desk at once. Runs against the seeded demo
// database; every case is deleted and every bed count put back afterwards.
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";
import request from "supertest";
import { createApp } from "../src/app.js";
import { LoginLimiter } from "../src/auth/loginLimiter.js";
import { CaseService, pendingGroupAsk } from "../src/cases/service.js";
import { CaseLimiter } from "../src/cases/caseLimiter.js";
import type { Notifier } from "../src/notify.js";
import { STAFF_PASSWORD, keepBeds, login, prisma } from "./helpers.js";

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

/** A case from Aftabnagar, still asking round 1 (no group given unless `extra` says so). */
async function askingCase(extra: Record<string, unknown> = {}) {
  const res = await request(app)
    .post("/cases")
    .send({
      type: "other", lang: "en", lat: 23.7667, lng: 90.4469, areaId: "aftabnagar", phone: "01009990004", consent: true,
      danger: { "other.unconscious": false, "other.bleeding": false, "other.severe": false },
      ...extra,
    });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  made.push(res.body.code);
  const c = await prisma.case.findUniqueOrThrow({ where: { code: res.body.code } });
  const [q, other, third] = await prisma.hospitalRequest.findMany({ where: { caseId: c.id }, orderBy: { rank: "asc" } });
  return { code: res.body.code as string, caseId: c.id, q: q!, other: other!, third: third! };
}

const askAs = async (q: { id: string; hospitalId: string }) => request(app).post(`/triage/requests/${q.id}/blood-group`).set(await auth(q.hospitalId)).send({});
const answer = (code: string, group: unknown) => request(app).post(`/cases/${code}/blood-group`).send({ group });
const deskView = async (q: { id: string; hospitalId: string }) => request(app).get(`/triage/requests/${q.id}`).set(await auth(q.hospitalId));

before(async () => {
  restoreBeds = await keepBeds();
});
beforeEach(() => {
  sent.length = 0;
});
after(async () => {
  await prisma.case.deleteMany({ where: { code: { in: made } } });
  await restoreBeds();
  await prisma.$disconnect();
});

describe("pendingGroupAsk", () => {
  const at = (s: number) => new Date(Date.UTC(2026, 11, 19, 10, 0, s));
  it("is the newest ask with no answer after it", () => {
    assert.equal(pendingGroupAsk([]), null);
    assert.deepEqual(pendingGroupAsk([{ at: at(1), kind: "blood_group_asked", data: { hospitalId: "merul" } }]), { at: at(1), hospitalId: "merul" });
    assert.equal(
      pendingGroupAsk([
        { at: at(1), kind: "blood_group_asked", data: { hospitalId: "merul" } },
        { at: at(2), kind: "blood_group_given", data: { group: "unknown" } },
      ]),
      null,
    );
    assert.deepEqual(
      pendingGroupAsk([
        { at: at(1), kind: "blood_group_asked", data: { hospitalId: "merul" } },
        { at: at(2), kind: "blood_group_given", data: { group: "unknown" } },
        { at: at(3), kind: "blood_group_asked", data: { hospitalId: "ekota" } },
      ]),
      { at: at(3), hospitalId: "ekota" },
    );
  });
});

describe("a hospital asks for the blood group", () => {
  it("saves the ask on the case, sends it to the family's room, and shows it after a reload", async () => {
    const { code, caseId, q } = await askingCase();
    sent.length = 0;
    const res = await askAs(q);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.status, "blood_group_asked");

    const saved = await prisma.caseEvent.findMany({ where: { caseId, kind: "blood_group_asked" } });
    assert.equal(saved.length, 1);
    assert.equal((saved[0]!.data as any).hospitalId, q.hospitalId);

    // Live: the family's room gets the status with the ask in it.
    const live = sent.find((m) => m.to === `case:${code}` && m.event === "case:status");
    assert.ok(live, "the family's room was told");
    assert.equal(live.payload.bloodGroupAsk.hospital.id, q.hospitalId);
    assert.ok(live.payload.bloodGroupAsk.hospital.nameEn && live.payload.bloodGroupAsk.hospital.nameBn);

    // A reload reads the same ask back.
    const reload = await request(app).get(`/cases/${code}`);
    assert.equal(reload.status, 200);
    assert.equal(reload.body.bloodGroupAsk.hospital.id, q.hospitalId);

    // The desk sees its own ask, not answered yet.
    const desk = await deskView(q);
    assert.equal(desk.body.case.bloodGroupAsk.here, true);
    assert.equal(desk.body.case.bloodGroupAsk.answered, false);
  });

  it("asking again while the family hasn't answered adds nothing", async () => {
    const { caseId, q } = await askingCase();
    assert.equal((await askAs(q)).status, 200);
    sent.length = 0;
    const again = await askAs(q);
    assert.equal(again.status, 200);
    assert.equal(await prisma.caseEvent.count({ where: { caseId, kind: "blood_group_asked" } }), 1);
    assert.equal(sent.length, 0, "nothing new was pushed");
  });

  it("is refused when the group is known, for a hospital not asked, and after this hospital forwarded", async () => {
    const known = await askingCase({ danger: { "other.unconscious": false, "other.bleeding": true, "other.severe": false }, bloodGroup: "A+" });
    const k = await askAs(known.q);
    assert.equal(k.status, 409);
    assert.equal(k.body.reason, "group_known");

    const { q, other } = await askingCase();
    // Another hospital's desk cannot use this request.
    const stranger = await request(app).post(`/triage/requests/${q.id}/blood-group`).set(await auth(other.hospitalId)).send({});
    assert.equal(stranger.status, 403);

    const fwd = await request(app).post(`/triage/requests/${other.id}/redirect`).set(await auth(other.hospitalId)).send({ reason: "No free bed" });
    assert.equal(fwd.status, 200, JSON.stringify(fwd.body));
    const after = await askAs(other);
    assert.equal(after.status, 409);
    assert.equal(after.body.reason, "not_open");
  });

  it("the hospital that took the patient can ask too", async () => {
    const { code, q } = await askingCase();
    const ok = await request(app).post(`/triage/requests/${q.id}/accept`).set(await auth(q.hospitalId)).send({ doctorName: "Dr. Test" });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    assert.equal((await askAs(q)).status, 200);
    assert.equal((await request(app).get(`/cases/${code}`)).body.bloodGroupAsk.hospital.id, q.hospitalId);
  });
});

describe("the family answers", () => {
  it("saves the group on the case and updates every desk still on the case at once", async () => {
    const { code, caseId, q, other, third } = await askingCase();
    await askAs(q);
    sent.length = 0;

    const res = await answer(code, "B+");
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.bloodGroup, "B+");
    assert.equal((await prisma.case.findUniqueOrThrow({ where: { id: caseId } })).bloodGroup, "B_POS");

    // Every hospital still asked is nudged, so its desk reloads the case.
    for (const h of [q, other, third]) {
      assert.ok(sent.some((m) => m.to === `hospital:${h.hospitalId}` && m.event === "request:changed"), `desk ${h.hospitalId} was told`);
    }
    // The family's screen drops the ask and shows the group.
    const live = sent.find((m) => m.to === `case:${code}` && m.event === "case:status");
    assert.equal(live?.payload.bloodGroupAsk, null);
    assert.equal(live?.payload.bloodGroup, "B+");

    const desk = await deskView(q);
    assert.equal(desk.body.case.bloodGroup, "B+");
    assert.equal(desk.body.case.bloodGroupAsk.answered, true);
    assert.equal(desk.body.case.bloodGroupAsk.answer, "B+");
    // Another desk sees the answer too, marked as not its own ask.
    const elsewhere = await deskView(other);
    assert.equal(elsewhere.body.case.bloodGroup, "B+");
    assert.equal(elsewhere.body.case.bloodGroupAsk.here, false);

    // Answered: a second answer is refused.
    assert.equal((await answer(code, "O+")).body.reason, "no_ask");
  });

  it("\"Don't know\" is saved as unknown, and the hospital may ask again later", async () => {
    const { code, caseId, q } = await askingCase();
    await askAs(q);
    assert.equal((await answer(code, "unknown")).status, 200);
    assert.equal((await prisma.case.findUniqueOrThrow({ where: { id: caseId } })).bloodGroup, "unknown");
    assert.equal((await request(app).get(`/cases/${code}`)).body.bloodGroupAsk, null);
    assert.equal((await askAs(q)).status, 200);
    assert.ok((await request(app).get(`/cases/${code}`)).body.bloodGroupAsk);
  });

  it("refuses an answer nobody asked for, a wrong group and a wrong code", async () => {
    const { code } = await askingCase();
    const none = await answer(code, "A+");
    assert.equal(none.status, 409);
    assert.equal(none.body.reason, "no_ask");
    assert.equal((await answer(code, "Z+")).status, 400);
    assert.equal((await answer(code, undefined)).status, 400);
    assert.equal((await answer("AAAAAAAAAAAAAAAA", "A+")).status, 404);
    assert.equal((await answer("bad", "A+")).status, 404);
  });
});
