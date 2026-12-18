import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import request from "supertest";
import { ADMIN_PASSWORD, STAFF_PASSWORD, login, newApp, prisma, sampleCase } from "./helpers.js";

const app = newApp();
let merul: string; // staff token, Merul Hospital
let triangle: string; // staff token, Triangle Hospital
let admin: string;
let caseCode: string;
let requestId: string;

before(async () => {
  [merul, triangle, admin] = await Promise.all([
    login(app, "merul@obhoy.test", STAFF_PASSWORD),
    login(app, "triangle@obhoy.test", STAFF_PASSWORD),
    login(app, "radar@obhoy.test", ADMIN_PASSWORD),
  ]);
  const created = await request(app).post("/cases").send(sampleCase);
  caseCode = created.body.code;
  const c = await prisma.case.findUniqueOrThrow({ where: { code: caseCode } });
  const now = new Date();
  const q = await prisma.hospitalRequest.create({
    data: { caseId: c.id, hospitalId: "merul", round: 1, rank: 1, sentAt: now, deadline: new Date(now.getTime() + 180_000), status: "waiting" },
  });
  requestId = q.id;
});

after(async () => {
  if (caseCode) await prisma.case.deleteMany({ where: { code: caseCode } });
  await prisma.$disconnect();
});

const as = (token: string) => ({ Authorization: `Bearer ${token}` });

describe("staff see only their own hospital", () => {
  it("lets Merul staff open Merul's request, with the family's phone", async () => {
    const res = await request(app).get(`/triage/requests/${requestId}`).set(as(merul));
    assert.equal(res.status, 200);
    assert.equal(res.body.hospitalId, "merul");
    assert.equal(res.body.case.phone, sampleCase.phone);
    assert.equal(res.body.case.bloodGroup, "O+");
  });

  it("blocks Triangle staff from reading or changing Merul's request", async () => {
    const read = await request(app).get(`/triage/requests/${requestId}`).set(as(triangle));
    assert.equal(read.status, 403);
    assert.equal(read.body.case, undefined);

    const mark = await request(app).post(`/triage/requests/${requestId}/read`).set(as(triangle));
    assert.equal(mark.status, 403);
    const row = await prisma.hospitalRequest.findUniqueOrThrow({ where: { id: requestId } });
    assert.equal(row.readAt, null);
  });

  it("leaves Merul's request out of Triangle's list", async () => {
    const res = await request(app).get("/triage/requests").set(as(triangle));
    assert.equal(res.status, 200);
    assert.ok(res.body.requests.every((q: { hospitalId: string }) => q.hospitalId === "triangle"));
    assert.ok(!res.body.requests.some((q: { id: string }) => q.id === requestId));
  });

  it("blocks Triangle staff from Merul's stock, but not their own", async () => {
    assert.equal((await request(app).get("/triage/hospitals/merul/stock").set(as(triangle))).status, 403);
    const put = await request(app).put("/triage/hospitals/merul/stock").set(as(triangle)).send({ antivenomVials: 999 });
    assert.equal(put.status, 403);
    assert.notEqual((await prisma.antivenomStock.findUniqueOrThrow({ where: { hospitalId: "merul" } })).vials, 999);

    assert.equal((await request(app).get("/triage/hospitals/triangle/stock").set(as(triangle))).status, 200);
  });

  it("lets Merul staff mark their request read", async () => {
    const res = await request(app).post(`/triage/requests/${requestId}/read`).set(as(merul));
    assert.equal(res.status, 200);
    assert.ok(res.body.readAt);
  });
});

describe("ADMIN (the Radar planner) sees counts, changes nothing", () => {
  it("never reads a request, a case or a family's details", async () => {
    assert.equal((await request(app).get("/triage/requests").set(as(admin))).status, 403);
    assert.equal((await request(app).get("/triage/requests?hospitalId=merul").set(as(admin))).status, 403);
    assert.equal((await request(app).get(`/triage/requests/${requestId}`).set(as(admin))).status, 403);
  });

  it("reads any hospital's stock, and Radar", async () => {
    assert.equal((await request(app).get("/triage/hospitals/merul/stock").set(as(admin))).status, 200);
    const radar = await request(app).get("/radar/hospitals").set(as(admin));
    assert.equal(radar.status, 200);
    // The 10 real hospitals; the fictional Radar demo ones only add to them.
    assert.equal(radar.body.hospitals.filter((h: { demo: boolean }) => !h.demo).length, 10);
  });

  it("cannot change stock", async () => {
    const res = await request(app).put("/triage/hospitals/merul/stock").set(as(admin)).send({ antivenomVials: 1 });
    assert.equal(res.status, 403);
  });

  it("keeps Radar from staff, and everything from anonymous callers", async () => {
    assert.equal((await request(app).get("/radar/hospitals").set(as(merul))).status, 403);
    assert.equal((await request(app).get("/radar/hospitals")).status, 401);
    assert.equal((await request(app).get(`/triage/requests/${requestId}`)).status, 401);
  });
});
