// Obhoy Radar: the sums, planner-only access, the privacy rule, the live link
// from the desk, mass casualty alerts, and that demo hospitals never take part
// in Help. Runs against the seeded database; everything made here is removed.
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import request from "supertest";
import { createApp } from "../src/app.js";
import { LoginLimiter } from "../src/auth/loginLimiter.js";
import { CaseService } from "../src/cases/service.js";
import { CaseLimiter } from "../src/cases/caseLimiter.js";
import { hashPassword } from "../src/lib/password.js";
import {
  ICU_TYPES,
  PRIVACY_MIN,
  REPORTING_MS,
  coverageBand,
  demoClock,
  groupSmall,
  readUpdatedAt,
  rankSupport,
  shortfall,
  shownCount,
  timeFrameWeeks,
  weeklyNeed,
  type DistrictFigures,
} from "../src/lib/radar.js";
import type { Notifier } from "../src/notify.js";
import { buildOverview } from "../src/radar/overview.js";
import { ADMIN_PASSWORD, STAFF_PASSWORD, keepBeds, login, prisma } from "./helpers.js";

const sent: { to: string; event: string; payload: any }[] = [];
const notifier: Notifier = {
  toCase: (code, event, payload) => void sent.push({ to: `case:${code}`, event, payload }),
  toHospital: (id, event, payload) => void sent.push({ to: `hospital:${id}`, event, payload }),
  toRadar: (event, payload) => void sent.push({ to: "radar", event, payload }),
};
const service = new CaseService(prisma, { notifier });
const app = createApp({ prisma, limiter: new LoginLimiter(), cases: service, caseLimiter: new CaseLimiter({ perPhone: 1000, perIp: 1000 }), radarDemo: true });
const as = (t: string) => ({ Authorization: `Bearer ${t}` });

describe("Radar sums", () => {
  it("counts the types that can need an ICU bed", () => {
    assert.deepEqual([...ICU_TYPES].sort(), ["breathing", "burns", "heart", "injury", "poisoning", "snakebite", "stroke"]);
  });

  it("puts coverage in bands: high 80%+, medium 50 to 79%, low under 50%", () => {
    assert.equal(coverageBand(80, 100), "high");
    assert.equal(coverageBand(79, 100), "medium");
    assert.equal(coverageBand(50, 100), "medium");
    assert.equal(coverageBand(49, 100), "low");
    assert.equal(coverageBand(0, 0), "low");
    assert.equal(coverageBand(214, 351), "medium");
  });

  it("short = weekly need over 28 days minus free ICU beds, never below 0", () => {
    assert.equal(weeklyNeed(140), 35);
    assert.equal(shortfall(35, 28), 7);
    assert.equal(shortfall(3, 10), 0);
  });

  it("gives 2 weeks when getting worse or 90%+ full, else 4", () => {
    assert.equal(timeFrameWeeks(7, 5, 0.5), 2);
    assert.equal(timeFrameWeeks(6, 6, 0.92), 2);
    assert.equal(timeFrameWeeks(6, 6, 0.6), 4);
    assert.equal(timeFrameWeeks(6, null, null), 4);
  });

  it("ranks support and sends to the nearest district with 3+ beds to spare", () => {
    const d = (id: string, lat: number, need: number, icuFree: number, extra: Partial<DistrictFigures> = {}): DistrictFigures => ({
      id, lat, lng: 90, need, icuFree, occupancy: 0.7, short: shortfall(need, icuFree), shortLastWeek: shortfall(need, icuFree), noData: false, ...extra,
    });
    const list = rankSupport([
      d("a", 24, 12, 3),
      d("b", 23, 10, 5),
      d("near", 24.1, 3, 5), // 2 to spare: too few
      d("far", 24.5, 2, 8), // 6 to spare
      d("blank", 24.05, 0, 20, { noData: true }),
    ]);
    assert.deepEqual(list.map((x) => [x.districtId, x.add]), [["a", 9], ["b", 5]]);
    assert.equal(list[0]!.sendTo?.districtId, "far");
    assert.equal(list[0]!.sendTo?.spare, 6);
  });

  it("never shows a district count under 5; those are added up as others", () => {
    const { shown, others } = groupSmall([{ id: "a", count: 11 }, { id: "b", count: 4 }, { id: "c", count: 1 }, { id: "d", count: 5 }]);
    assert.deepEqual(shown.map((r) => r.id), ["a", "d"]);
    assert.equal(others, 5);
    assert.equal(shownCount(4), null);
    assert.equal(shownCount(5), 5);
  });

  it("reads the demo as just seeded: its times move with the clock, real ones never", () => {
    const seededAt = new Date("2026-12-18T10:00:00Z");
    const now = new Date("2026-12-20T13:00:00Z"); // 2 days and 3 hours later
    const clock = demoClock(seededAt, now);
    assert.equal(clock.shiftMs, 51 * 3600_000);
    assert.equal(clock.shiftDays, 2);
    const updated = new Date("2026-12-18T02:00:00Z"); // 8 h before seeding
    assert.equal(readUpdatedAt(updated, true, clock).getTime(), now.getTime() - 8 * 3600_000);
    assert.equal(readUpdatedAt(updated, false, clock), updated);
    assert.deepEqual(demoClock(null, now), { shiftMs: 0, shiftDays: 0 });
  });
});

describe("Radar API", () => {
  let admin = "";
  let staff = "";
  let desk: { hospitalId: string; districtId: string; totalBeds: number; freeBeds: number };
  let restoreBeds: () => Promise<void> = async () => undefined;

  before(async () => {
    restoreBeds = await keepBeds();
    admin = await login(app, "radar@obhoy.test", ADMIN_PASSWORD);
    // A real hospital with an ICU and a desk login.
    const unit = await prisma.hospitalUnit.findFirstOrThrow({
      where: { unit: "icu", totalBeds: { gte: 2 }, hospital: { demo: false, staff: { some: {} } } },
      select: { hospitalId: true, totalBeds: true, freeBeds: true, hospital: { select: { districtId: true } } },
      orderBy: { hospitalId: "asc" },
    });
    desk = { hospitalId: unit.hospitalId, districtId: unit.hospital.districtId, totalBeds: unit.totalBeds, freeBeds: unit.freeBeds };
    staff = await login(app, `${desk.hospitalId}@obhoy.test`, STAFF_PASSWORD);
  });
  after(async () => {
    await restoreBeds();
  });

  it("is for planners only", async () => {
    assert.equal((await request(app).get("/radar/overview")).status, 401);
    assert.equal((await request(app).get("/radar/overview").set(as(staff))).status, 403);
    assert.equal((await request(app).post("/radar/mass-casualty").set(as(staff)).send({ districtId: "dhaka", note: "x" })).status, 403);
  });

  it("gives all 64 districts in 8 divisions, and totals that add up", async () => {
    const res = await request(app).get("/radar/overview").set(as(admin));
    assert.equal(res.status, 200);
    const o = res.body;
    assert.equal(o.districts.length, 64);
    assert.equal(o.divisions.length, 8);
    assert.equal(o.national.short, o.districts.reduce((n: number, d: any) => n + d.short, 0));
    assert.equal(o.national.trend.length, 5);
    assert.equal(o.national.trend[4].short, o.national.short);
    assert.ok(["high", "medium", "low"].includes(o.coverage.band));
    for (const d of o.districts) {
      assert.equal(d.short, d.noData ? 0 : Math.max(0, d.need - d.icuFree), d.id);
      // Privacy: a district's own count is either hidden or 5+.
      assert.ok(d.unplaced7 === null || d.unplaced7 >= PRIVACY_MIN, `${d.id}: ${d.unplaced7}`);
    }
    for (const v of o.divisions) {
      for (const x of v.unplaced.districts) assert.ok(x.count >= PRIVACY_MIN);
      const listed = v.unplaced.districts.reduce((n: number, x: any) => n + x.count, 0);
      assert.equal(listed + v.unplaced.others, v.unplaced.total, v.id);
    }
    assert.ok(!JSON.stringify(o).includes("phone"), "no phone numbers on Radar");
  });

  it("shows a desk's bed change on Radar at once", async () => {
    const before = (await request(app).get("/radar/overview").set(as(admin))).body;
    const target = desk.freeBeds === desk.totalBeds ? desk.freeBeds - 1 : desk.freeBeds + 1;
    sent.length = 0;
    const put = await request(app).put(`/triage/hospitals/${desk.hospitalId}/beds`).set(as(staff)).send({ units: [{ unit: "icu", freeBeds: target }] });
    assert.equal(put.status, 200, JSON.stringify(put.body));
    assert.deepEqual(sent.find((s) => s.to === "radar")?.payload, { hospitalId: desk.hospitalId, districtId: desk.districtId });
    const afterward = (await request(app).get("/radar/overview").set(as(admin))).body;
    const was = before.districts.find((d: any) => d.id === desk.districtId);
    const now = afterward.districts.find((d: any) => d.id === desk.districtId);
    assert.equal(now.icuFree - was.icuFree, target - desk.freeBeds);
    assert.equal(now.short, Math.max(0, now.need - now.icuFree));
  });

  it("counts confirmed beds as an update, even with the same numbers", async () => {
    // Two days without an update: not reporting.
    const stale = new Date(Date.now() - 2 * 86_400_000);
    await prisma.hospitalUnit.updateMany({ where: { hospitalId: desk.hospitalId }, data: { updatedAt: stale } });
    const listed = async () =>
      (await request(app).get(`/radar/districts/${desk.districtId}/hospitals`).set(as(admin))).body.hospitals.find((h: any) => h.id === desk.hospitalId);
    assert.equal((await listed()).reporting, false);
    const units = await prisma.hospitalUnit.findMany({ where: { hospitalId: desk.hospitalId }, select: { unit: true, freeBeds: true } });
    const put = await request(app).put(`/triage/hospitals/${desk.hospitalId}/beds`).set(as(staff)).send({ units });
    assert.equal(put.status, 200, JSON.stringify(put.body));
    // The numbers stay as they were; only the update time moves.
    for (const u of units) assert.equal(put.body.units.find((x: any) => x.unit === u.unit)?.freeBeds, u.freeBeds);
    const again = await listed();
    assert.equal(again.reporting, true);
    assert.ok(Date.now() - new Date(again.updatedAt).getTime() < 60_000);
  });

  it("keeps free beds within the unit and the desk to its own hospital", async () => {
    const tooMany = await request(app).put(`/triage/hospitals/${desk.hospitalId}/beds`).set(as(staff)).send({ units: [{ unit: "icu", freeBeds: desk.totalBeds + 1 }] });
    assert.equal(tooMany.status, 400);
    const other = await prisma.hospital.findFirstOrThrow({ where: { demo: false, id: { not: desk.hospitalId } }, select: { id: true } });
    assert.equal((await request(app).put(`/triage/hospitals/${other.id}/beds`).set(as(staff)).send({ units: [{ unit: "icu", freeBeds: 0 }] })).status, 403);
    assert.equal((await request(app).put(`/triage/hospitals/${desk.hospitalId}/beds`).set(as(admin)).send({ units: [{ unit: "icu", freeBeds: 0 }] })).status, 403);
  });

  it("rings the district's real desks on a mass casualty, and shows ICU beds near it", async () => {
    sent.length = 0;
    const res = await request(app).post("/radar/mass-casualty").set(as(admin)).send({ districtId: desk.districtId, note: "Bus crash on the highway (test)" });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    const id = res.body.alert.id as string;
    try {
      const realDesks = await prisma.hospital.findMany({ where: { districtId: desk.districtId, demo: false }, select: { id: true } });
      const rung = sent.filter((s) => s.event === "mass-casualty" && s.to.startsWith("hospital:")).map((s) => s.to.slice(9));
      assert.deepEqual(rung.sort(), realDesks.map((h) => h.id).sort());
      assert.ok(sent.some((s) => s.to === "radar" && s.event === "mass-casualty"));
      assert.equal(res.body.nearby[0].districtId, desk.districtId);

      const deskView = await request(app).get("/triage/desk").set(as(staff));
      assert.ok(deskView.body.alerts.some((a: any) => a.id === id));
      const overview = await request(app).get("/radar/overview").set(as(admin));
      assert.ok(overview.body.massCasualty.some((a: any) => a.id === id));

      assert.equal((await request(app).post(`/radar/mass-casualty/${id}/end`).set(as(admin))).status, 200);
      const deskAfter = await request(app).get("/triage/desk").set(as(staff));
      assert.ok(!deskAfter.body.alerts.some((a: any) => a.id === id));
    } finally {
      await prisma.massCasualty.deleteMany({ where: { id } });
    }
  });

  it("lists a district's hospitals", async () => {
    const res = await request(app).get(`/radar/districts/${desk.districtId}/hospitals`).set(as(admin));
    assert.equal(res.status, 200);
    assert.ok(res.body.hospitals.some((h: any) => h.id === desk.hospitalId && h.demo === false));
    assert.equal((await request(app).get("/radar/districts/nowhere/hospitals").set(as(admin))).status, 404);
  });
});

describe("the demo never goes stale", () => {
  it("reports the same demo hospitals two days later; only real ones age", async () => {
    const now = new Date();
    const later = new Date(now.getTime() + 48 * 3600_000);
    // Real hospitals reporting at a given time, straight from their units.
    const real = await prisma.hospital.findMany({ where: { demo: false }, select: { units: { select: { updatedAt: true } } } });
    const realReporting = (t: Date) =>
      real.filter((h) => h.units.some((u) => t.getTime() - u.updatedAt.getTime() <= REPORTING_MS)).length;
    const [a, b] = await Promise.all([buildOverview(prisma, { demo: true, now }), buildOverview(prisma, { demo: true, now: later })]);
    assert.equal(a.coverage.hospitals, b.coverage.hospitals);
    assert.equal(a.coverage.reporting - realReporting(now), b.coverage.reporting - realReporting(later));
  });
});

describe("demo hospitals never take part in Help", () => {
  const id = "demo-test-perfect";
  const email = "demo-test-desk@obhoy.test";
  const codes: string[] = [];

  before(async () => {
    // A demo hospital right where the case is, with every unit, doctor and machine.
    await prisma.hospital.create({
      data: {
        id, demo: true, nameEn: "Test Demo Hospital", nameBn: "টেস্ট ডেমো হাসপাতাল", kind: "private", districtId: "dhaka",
        addressEn: "Aftabnagar (demo)", addressBn: "আফতাবনগর (ডেমো)", lat: 23.7667, lng: 90.4469, phone: "01009999999",
        units: { create: (["emergency", "icu", "hdu", "maternity", "ccu"] as const).map((unit) => ({ unit, totalBeds: 50, freeBeds: 50 })) },
        specialists: {
          create: (["emergency_physician", "obstetrician", "anaesthetist", "surgeon", "cardiologist", "medicine"] as const).map((specialty) => ({ specialty, onDuty: true })),
        },
        equipment: { create: (["operating_theatre", "xray", "ecg"] as const).map((equipment) => ({ equipment, working: true })) },
      },
    });
  });
  after(async () => {
    await prisma.case.deleteMany({ where: { code: { in: codes } } });
    await prisma.user.deleteMany({ where: { email } });
    await prisma.hospital.deleteMany({ where: { id } });
  });

  it("is never asked, even when it is the closest and has everything", async () => {
    const res = await request(app)
      .post("/cases")
      .send({
        type: "other", lang: "en", lat: 23.7667, lng: 90.4469, areaId: "aftabnagar", phone: "01009990003", consent: true,
        danger: { "other.unconscious": false, "other.bleeding": false, "other.severe": false },
      });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    codes.push(res.body.code);
    const c = await prisma.case.findUniqueOrThrow({ where: { code: res.body.code }, select: { id: true, plan: true, skipped: true } });
    assert.ok(!JSON.stringify(c.plan).includes(id), "not in the plan");
    assert.ok(!JSON.stringify(c.skipped).includes(id), "not even considered");
    assert.equal(await prisma.hospitalRequest.count({ where: { hospitalId: id } }), 0);
  });

  it("has no desk login, and a login made for one is refused", async () => {
    assert.equal(await prisma.user.count({ where: { hospital: { demo: true }, NOT: { email } } }), 0);
    await prisma.user.create({ data: { role: "HOSPITAL_STAFF", email, displayName: "Demo desk", hospitalId: id, passwordHash: await hashPassword(STAFF_PASSWORD) } });
    const res = await request(app).post("/auth/login").send({ email, password: STAFF_PASSWORD });
    assert.equal(res.status, 401);
  });

  it("is left out of Radar when RADAR_DEMO is off", async () => {
    const realOnly = createApp({ prisma, limiter: new LoginLimiter(), cases: service, radarDemo: false });
    const admin = await login(realOnly, "radar@obhoy.test", ADMIN_PASSWORD);
    const res = await request(realOnly).get("/radar/hospitals").set(as(admin));
    assert.equal(res.status, 200);
    assert.ok(res.body.hospitals.length > 0);
    assert.ok(res.body.hospitals.every((h: any) => h.demo === false));
  });
});

describe("a case no hospital takes reaches Radar", () => {
  const codes: string[] = [];
  after(async () => {
    await prisma.case.deleteMany({ where: { code: { in: codes } } });
  });

  it("sends only its status, nothing about the case itself", async () => {
    sent.length = 0;
    // Shariatpur has no hospital within 40 km.
    const res = await request(app)
      .post("/cases")
      .send({
        type: "heart", lang: "en", lat: 23.2423, lng: 90.4348, areaId: "shariatpur", phone: "01009990004", consent: true,
        danger: { "heart.pain": true, "heart.spread": false, "heart.breath": false },
      });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    codes.push(res.body.code);
    const msg = sent.find((s) => s.to === "radar" && s.event === "case:changed");
    // Only the status: no case id, code, district or type reaches Radar one case at a time.
    assert.deepEqual(msg?.payload, { status: "no_hospital" });
  });
});
