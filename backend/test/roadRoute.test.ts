// The road route on the desk map: OSRM's answer is checked, a slow or failed
// OSRM gives null (the map then draws a dashed straight line), each case and
// hospital is asked once, and only the asked hospital's staff can read it.
// OSRM itself is never called here: every test passes a fake fetch.
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import request from "supertest";
import { createApp } from "../src/app.js";
import { LoginLimiter } from "../src/auth/loginLimiter.js";
import { CaseService } from "../src/cases/service.js";
import { CaseLimiter } from "../src/cases/caseLimiter.js";
import { RoadRouter, parseOsrm } from "../src/lib/roadRoute.js";
import type { Notifier } from "../src/notify.js";
import { STAFF_PASSWORD, keepBeds, login, prisma } from "./helpers.js";

const A = { lat: 23.7667, lng: 90.4469 };
const B = { lat: 23.7616, lng: 90.4288 };
const osrm = (coords: [number, number][], distance = 2734, duration = 412) => ({
  code: "Ok",
  routes: [{ distance, duration, geometry: { type: "LineString", coordinates: coords } }],
});
const okFetch = (body: unknown, calls: string[] = []) =>
  async (url: string) => {
    calls.push(url);
    return { ok: true, json: async () => body };
  };

describe("parseOsrm", () => {
  it("turns OSRM's [lng, lat] into [lat, lng], km to one decimal, minutes rounded", () => {
    const r = parseOsrm(osrm([[90.4469, 23.7667], [90.44, 23.765], [90.4288, 23.7616]]));
    assert.deepEqual(r?.points, [[23.7667, 90.4469], [23.765, 90.44], [23.7616, 90.4288]]);
    assert.equal(r?.km, 2.7);
    assert.equal(r?.minutes, 7);
  });
  it("refuses anything that isn't a usable route", () => {
    assert.equal(parseOsrm(null), null);
    assert.equal(parseOsrm({ code: "NoRoute", routes: [] }), null);
    assert.equal(parseOsrm(osrm([[90.4469, 23.7667]])), null, "one point is not a line");
    assert.equal(parseOsrm(osrm([[90.4469, "x" as unknown as number], [90.4, 23.7]])), null);
    assert.equal(parseOsrm({ code: "Ok", routes: [{ distance: "far", duration: 1, geometry: { coordinates: [[1, 2], [3, 4]] } }] }), null);
  });
});

describe("RoadRouter", () => {
  it("asks OSRM once per case and hospital, with only the two points", async () => {
    const calls: string[] = [];
    const roads = new RoadRouter({ fetch: okFetch(osrm([[90.4469, 23.7667], [90.4288, 23.7616]]), calls) });
    const [r1, r2] = await Promise.all([roads.route("case1|h", A, B), roads.route("case1|h", A, B)]);
    const r3 = await roads.route("case1|h", A, B);
    assert.ok(r1 && r1 === r2 && r2 === r3);
    assert.equal(calls.length, 1, "two at once and a later one share the first answer");
    assert.match(calls[0]!, /^https:\/\/router\.project-osrm\.org\/route\/v1\/driving\/90\.44690,23\.76670;90\.42880,23\.76160\?/);
    await roads.route("case2|h", A, B);
    assert.equal(calls.length, 2, "another case asks again");
  });

  it("gives up after the timeout (4 s by default) and answers null", async () => {
    const slow = (_url: string, init: { signal: AbortSignal }) =>
      new Promise<never>((_ok, bad) => init.signal.addEventListener("abort", () => bad(new Error("aborted"))));
    const roads = new RoadRouter({ fetch: slow, timeoutMs: 50 });
    const t0 = Date.now();
    assert.equal(await roads.route("k", A, B), null);
    assert.ok(Date.now() - t0 < 2000);
    assert.equal(new RoadRouter()["timeoutMs"], 4000);
  });

  it("a failure is remembered for a minute, then OSRM is tried again", async () => {
    let now = 0;
    let n = 0;
    const roads = new RoadRouter({
      now: () => now,
      fetch: async () => {
        n++;
        if (n === 1) throw new Error("network");
        return { ok: true, json: async () => osrm([[90.4469, 23.7667], [90.4288, 23.7616]]) };
      },
    });
    assert.equal(await roads.route("k", A, B), null);
    now = 30_000;
    assert.equal(await roads.route("k", A, B), null);
    assert.equal(n, 1, "not asked again inside the minute");
    now = 61_000;
    assert.ok(await roads.route("k", A, B));
    assert.equal(n, 2);
  });

  it("a bad status or a point outside Bangladesh is null, without a call for the latter", async () => {
    const calls: string[] = [];
    const bad = new RoadRouter({ fetch: async (url: string) => (calls.push(url), { ok: false, json: async () => ({}) }) });
    assert.equal(await bad.route("k", A, B), null);
    assert.equal(await bad.route("k2", { lat: 51.5, lng: -0.1 }, B), null);
    assert.equal(calls.length, 1);
  });
});

describe("GET /triage/requests/:id/route", () => {
  const sent: unknown[] = [];
  const notifier: Notifier = { toCase: () => void sent.push(1), toHospital: () => void sent.push(1), toRadar: () => void sent.push(1) };
  const calls: string[] = [];
  const roads = new RoadRouter({ fetch: okFetch(osrm([[90.4469, 23.7667], [90.44, 23.765], [90.4288, 23.7616]]), calls) });
  const service = new CaseService(prisma, { notifier });
  const app = createApp({ prisma, limiter: new LoginLimiter(), cases: service, caseLimiter: new CaseLimiter({ perPhone: 1000, perIp: 1000 }), roads });
  const made: string[] = [];
  let restoreBeds: () => Promise<void> = async () => undefined;
  before(async () => {
    restoreBeds = await keepBeds();
  });
  after(async () => {
    await prisma.case.deleteMany({ where: { code: { in: made } } });
    await restoreBeds();
    await prisma.$disconnect();
  });

  it("the asked hospital gets the route (cached); another hospital gets 403; a bad id 404", async () => {
    const res = await request(app)
      .post("/cases")
      .send({
        type: "other", lang: "en", lat: A.lat, lng: A.lng, areaId: "aftabnagar", phone: "01009990005", consent: true,
        danger: { "other.unconscious": false, "other.bleeding": false, "other.severe": false },
      });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    made.push(res.body.code);
    const c = await prisma.case.findUniqueOrThrow({ where: { code: res.body.code } });
    const [q] = await prisma.hospitalRequest.findMany({ where: { caseId: c.id }, orderBy: { rank: "asc" }, take: 1 });
    const mine = { Authorization: `Bearer ${await login(app, `${q!.hospitalId}@obhoy.test`, STAFF_PASSWORD)}` };

    const r1 = await request(app).get(`/triage/requests/${q!.id}/route`).set(mine);
    assert.equal(r1.status, 200);
    assert.equal(r1.body.route.points.length, 3);
    assert.equal(r1.body.route.minutes, 7);
    assert.match(calls[0]!, /90\.44690,23\.76670;/, "from the family's set place");
    await request(app).get(`/triage/requests/${q!.id}/route`).set(mine);
    assert.equal(calls.length, 1, "asked once per case");

    const others = await prisma.hospital.findFirstOrThrow({ where: { id: { not: q!.hospitalId }, staff: { some: {} } }, select: { id: true } });
    const theirs = { Authorization: `Bearer ${await login(app, `${others.id}@obhoy.test`, STAFF_PASSWORD)}` };
    assert.equal((await request(app).get(`/triage/requests/${q!.id}/route`).set(theirs)).status, 403);
    assert.equal((await request(app).get(`/triage/requests/00000000-0000-4000-8000-000000000000/route`).set(mine)).status, 404);
    assert.equal((await request(app).get(`/triage/requests/${q!.id}/route`)).status, 401);
  });

  it("the family gets the same route only after a hospital accepted (one OSRM call for both)", async () => {
    calls.length = 0;
    const res = await request(app)
      .post("/cases")
      .send({
        type: "other", lang: "en", lat: A.lat, lng: A.lng, areaId: "aftabnagar", phone: "01009990005", consent: true,
        danger: { "other.unconscious": false, "other.bleeding": false, "other.severe": false },
      });
    assert.equal(res.status, 201);
    const code = res.body.code as string;
    made.push(code);
    assert.equal((await request(app).get("/cases/AAAAAAAAAAAAAAAA/route")).status, 404);
    const early = await request(app).get(`/cases/${code}/route`);
    assert.equal(early.status, 409, "nothing to drive to before an accept");
    assert.equal(early.body.reason, "not_accepted");

    const c = await prisma.case.findUniqueOrThrow({ where: { code } });
    const [q] = await prisma.hospitalRequest.findMany({ where: { caseId: c.id }, orderBy: { rank: "asc" }, take: 1 });
    const mine = { Authorization: `Bearer ${await login(app, `${q!.hospitalId}@obhoy.test`, STAFF_PASSWORD)}` };
    assert.equal((await request(app).post(`/triage/requests/${q!.id}/accept`).set(mine).send({ doctorName: "Dr. Test" })).status, 200);

    const fam = await request(app).get(`/cases/${code}/route`);
    assert.equal(fam.status, 200);
    assert.equal(fam.body.route.points.length, 3);
    const desk = await request(app).get(`/triage/requests/${q!.id}/route`).set(mine);
    assert.deepEqual(desk.body.route, fam.body.route);
    assert.equal(calls.length, 1, "the desk and the family share one answer");
  });
});
