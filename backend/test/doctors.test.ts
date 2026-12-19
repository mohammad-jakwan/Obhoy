// Doctors: the desk lists its hospital's doctors, and on Accept may pick one
// (optional), who the family then sees. The named list needs the doctors
// migration; until it has run the desk gets an empty list and Accept still
// works with a typed name or none. Runs against the seeded demo database; every
// case and doctor made here is deleted afterwards.
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import request from "supertest";
import { createApp } from "../src/app.js";
import { LoginLimiter } from "../src/auth/loginLimiter.js";
import { CaseService } from "../src/cases/service.js";
import { CaseLimiter } from "../src/cases/caseLimiter.js";
import { STAFF_PASSWORD, keepBeds, login, prisma } from "./helpers.js";

const service = new CaseService(prisma);
const app = createApp({ prisma, limiter: new LoginLimiter(), cases: service, caseLimiter: new CaseLimiter({ perPhone: 1000, perIp: 1000 }) });
const made: string[] = [];
const madeDoctors: string[] = [];
let restoreBeds: () => Promise<void> = async () => undefined;
const tokens = new Map<string, string>();
const auth = async (hospitalId: string) => {
  if (!tokens.has(hospitalId)) tokens.set(hospitalId, await login(app, `${hospitalId}@obhoy.test`, STAFF_PASSWORD));
  return { Authorization: `Bearer ${tokens.get(hospitalId)!}` };
};

// Read before the tests are declared: their skip options are fixed when declared.
const tableRows = await prisma.$queryRaw<{ n: bigint }[]>`select count(*) as n from information_schema.tables where table_schema = 'public' and table_name = 'doctors'`;
const ready = Number(tableRows[0]?.n ?? 0) > 0;

async function askingCase() {
  const res = await request(app)
    .post("/cases")
    .send({
      type: "other", lang: "en", lat: 23.7667, lng: 90.4469, areaId: "aftabnagar", phone: "01009990032", consent: true,
      danger: { "other.unconscious": false, "other.bleeding": false, "other.severe": false },
    });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  made.push(res.body.code);
  const c = await prisma.case.findUniqueOrThrow({ where: { code: res.body.code } });
  const [q] = await prisma.hospitalRequest.findMany({ where: { caseId: c.id, round: 1 }, orderBy: { rank: "asc" } });
  return { code: res.body.code as string, caseId: c.id, q: q! };
}
const accept = async (q: { id: string; hospitalId: string }, body: object) =>
  request(app).post(`/triage/requests/${q.id}/accept`).set(await auth(q.hospitalId)).send(body);

before(async () => {
  restoreBeds = await keepBeds();
});
after(async () => {
  await prisma.case.deleteMany({ where: { code: { in: made } } });
  if (ready && madeDoctors.length) await prisma.doctor.deleteMany({ where: { id: { in: madeDoctors } } });
  await restoreBeds();
  await prisma.$disconnect();
});

describe("Accept: the doctor is optional", () => {
  it("accepts with no doctor; the family sees no name", async () => {
    const { code, q } = await askingCase();
    assert.equal((await accept(q, {})).status, 200);
    const s = (await request(app).get(`/cases/${code}`)).body;
    assert.equal(s.status, "accepted");
    assert.equal(s.accepted.doctorName, null);
  });

  it("a typed name is kept on the case and shown to the family", async () => {
    const { code, caseId, q } = await askingCase();
    assert.equal((await accept(q, { doctorName: "Dr. Typed Name" })).status, 200);
    assert.equal((await prisma.case.findUniqueOrThrow({ where: { id: caseId } })).doctorName, "Dr. Typed Name");
    assert.equal((await request(app).get(`/cases/${code}`)).body.accepted.doctorName, "Dr. Typed Name");
  });

  it("a doctor id that isn't this hospital's is refused, and nothing changes", async () => {
    const { caseId, q } = await askingCase();
    const res = await accept(q, { doctorId: "00000000-0000-4000-8000-000000000000" });
    assert.equal(res.status, 400);
    assert.equal(res.body.reason, "unknown_doctor");
    assert.equal((await prisma.case.findUniqueOrThrow({ where: { id: caseId } })).status, "asking");
  });

  it("refuses a malformed doctor id or a one-letter name", async () => {
    const { q } = await askingCase();
    assert.equal((await accept(q, { doctorId: "not-a-uuid" })).status, 400);
    assert.equal((await accept(q, { doctorName: "D" })).status, 400);
  });
});

describe("before the doctors migration", () => {
  it("the desk gets an empty list and says it isn't ready", { skip: ready ? "the migration has run" : false }, async () => {
    const res = await request(app).get("/triage/desk").set(await auth("merul"));
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.doctors, []);
    assert.equal(res.body.doctorsReady, false);
  });
});

describe("with the doctors migration", () => {
  it("lists this hospital's doctors, on duty first, never another hospital's", { skip: ready ? false : "needs the doctors migration" }, async () => {
    const mine = await prisma.doctor.create({ data: { hospitalId: "merul", name: "Dr. Test Ondu", specialty: "medicine", onDuty: true } });
    const off = await prisma.doctor.create({ data: { hospitalId: "merul", name: "Dr. Test Offd", specialty: "surgeon", onDuty: false } });
    const theirs = await prisma.doctor.create({ data: { hospitalId: "ekota", name: "Dr. Test Other", specialty: "medicine", onDuty: true } });
    madeDoctors.push(mine.id, off.id, theirs.id);
    const res = await request(app).get("/triage/desk").set(await auth("merul"));
    assert.equal(res.body.doctorsReady, true);
    const ids = res.body.doctors.map((d: { id: string }) => d.id);
    assert.ok(ids.includes(mine.id) && ids.includes(off.id));
    assert.ok(!ids.includes(theirs.id));
    assert.ok(ids.indexOf(mine.id) < ids.indexOf(off.id), "on duty first");
    const d = res.body.doctors.find((x: { id: string }) => x.id === mine.id);
    assert.deepEqual({ name: d.name, specialty: d.specialty, onDuty: d.onDuty }, { name: "Dr. Test Ondu", specialty: "medicine", onDuty: true });
  });

  it("the picked doctor is saved on the case and the family sees the name", { skip: ready ? false : "needs the doctors migration" }, async () => {
    const { code, caseId, q } = await askingCase();
    const doc = await prisma.doctor.create({ data: { hospitalId: q.hospitalId, name: "Dr. Test Picked", specialty: "emergency_physician", onDuty: true } });
    madeDoctors.push(doc.id);
    assert.equal((await accept(q, { doctorId: doc.id })).status, 200);
    assert.equal((await prisma.case.findUniqueOrThrow({ where: { id: caseId } })).doctorName, "Dr. Test Picked");
    assert.equal((await request(app).get(`/cases/${code}`)).body.accepted.doctorName, "Dr. Test Picked");
    const ev = await prisma.caseEvent.findFirstOrThrow({ where: { caseId, kind: "accepted" } });
    assert.equal((ev.data as { doctorId?: string }).doctorId, doc.id);
  });
});
