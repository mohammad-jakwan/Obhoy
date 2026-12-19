// The family cancels a request on Help: every hospital still asked is
// withdrawn, a held bed is given back and the desks are told. Until the
// migration adding "cancelled" has run, cancelling answers 503 and changes
// nothing. Runs against the seeded demo database; every case is deleted and
// every bed count put back afterwards.
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";
import request from "supertest";
import { createApp } from "../src/app.js";
import { LoginLimiter } from "../src/auth/loginLimiter.js";
import { CaseService } from "../src/cases/service.js";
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
let ready = false;

async function askingCase() {
  const res = await request(app)
    .post("/cases")
    .send({
      type: "other", lang: "en", lat: 23.7667, lng: 90.4469, areaId: "aftabnagar", phone: "01009990005", consent: true,
      danger: { "other.unconscious": false, "other.bleeding": false, "other.severe": false },
    });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  made.push(res.body.code);
  const c = await prisma.case.findUniqueOrThrow({ where: { code: res.body.code } });
  const qs = await prisma.hospitalRequest.findMany({ where: { caseId: c.id }, orderBy: { rank: "asc" } });
  return { code: res.body.code as string, caseId: c.id, qs };
}
const cancel = (code: string) => request(app).post(`/cases/${code}/cancel`).send({});

// Read before the tests are declared: their skip options are fixed when declared.
const enumRows = await prisma.$queryRaw<{ n: bigint }[]>`
  select count(*) as n from pg_enum e join pg_type t on t.oid = e.enumtypid where t.typname = 'CaseStatus' and e.enumlabel = 'cancelled'`;
ready = Number(enumRows[0]?.n ?? 0) > 0;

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

describe("POST /cases/:code/cancel", () => {
  it("a wrong or malformed code is 404", async () => {
    assert.equal((await cancel("AAAAAAAAAAAAAAAA")).status, 404);
    assert.equal((await cancel("bad")).status, 404);
  });

  it("before the migration: 503 and nothing changes", { skip: ready ? "the migration has run" : false }, async () => {
    const { code, caseId } = await askingCase();
    const res = await cancel(code);
    assert.equal(res.status, 503);
    assert.equal(res.body.reason, "cancel_not_ready");
    assert.equal((await prisma.case.findUniqueOrThrow({ where: { id: caseId } })).status, "asking");
    assert.equal(await prisma.hospitalRequest.count({ where: { caseId, status: "waiting" } }), 3);
    assert.equal(await prisma.caseEvent.count({ where: { caseId, kind: "family_cancelled" } }), 0);
  });

  it("while asking: closes the case, withdraws every hospital and tells their desks", { skip: ready ? false : "needs the cancelled migration" }, async () => {
    const { code, caseId, qs } = await askingCase();
    sent.length = 0;
    const res = await cancel(code);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const c = await prisma.case.findUniqueOrThrow({ where: { id: caseId } });
    assert.equal(c.status, "cancelled");
    assert.ok(c.closedAt);
    assert.equal(c.roundDeadline, null);
    assert.equal(await prisma.hospitalRequest.count({ where: { caseId, status: "withdrawn" } }), qs.length);
    for (const q of qs) assert.ok(sent.some((m) => m.to === `hospital:${q.hospitalId}` && m.event === "request:changed"));
    const live = sent.find((m) => m.to === `case:${code}` && m.event === "case:status");
    assert.equal(live?.payload.status, "cancelled");
    assert.equal((await service.tick([caseId])), 0, "a cancelled case is never asked again");
    // Already closed: a second cancel is refused.
    assert.equal((await cancel(code)).body.reason, "closed");
  });

  it("after a hospital took the patient: gives the held bed back", { skip: ready ? false : "needs the cancelled migration" }, async () => {
    const { code, caseId, qs } = await askingCase();
    const q = qs[0]!;
    const token = await login(app, `${q.hospitalId}@obhoy.test`, STAFF_PASSWORD);
    const ok = await request(app).post(`/triage/requests/${q.id}/accept`).set({ Authorization: `Bearer ${token}` }).send({ doctorName: "Dr. Test" });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    const c = await prisma.case.findUniqueOrThrow({ where: { id: caseId } });
    const unit = { hospitalId_unit: { hospitalId: q.hospitalId, unit: c.acceptedUnit! } };
    const held = (await prisma.hospitalUnit.findUniqueOrThrow({ where: unit })).freeBeds;

    assert.equal((await cancel(code)).status, 200);
    const after = await prisma.case.findUniqueOrThrow({ where: { id: caseId } });
    assert.equal(after.status, "cancelled");
    assert.equal(after.bedHeld, false);
    if (c.bedHeld) assert.equal((await prisma.hospitalUnit.findUniqueOrThrow({ where: unit })).freeBeds, held + 1);
    assert.ok(sent.some((m) => m.to === `hospital:${q.hospitalId}` && m.event === "request:changed"));
  });
});
