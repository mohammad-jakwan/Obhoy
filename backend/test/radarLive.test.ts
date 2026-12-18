// Radar's map: live cases added up by district (never a single case), and
// the hospitals' points. Runs against the seeded demo database; every case
// made here is deleted and every bed count put back afterwards.
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import request from "supertest";
import { createApp } from "../src/app.js";
import { LoginLimiter } from "../src/auth/loginLimiter.js";
import { CaseService } from "../src/cases/service.js";
import { CaseLimiter } from "../src/cases/caseLimiter.js";
import { PRIVACY_MIN } from "../src/lib/radar.js";
import { silentNotifier } from "../src/notify.js";
import { ADMIN_PASSWORD, STAFF_PASSWORD, keepBeds, login, prisma } from "./helpers.js";

const service = new CaseService(prisma, { notifier: silentNotifier });
const app = createApp({ prisma, limiter: new LoginLimiter(), cases: service, caseLimiter: new CaseLimiter({ perPhone: 1000, perIp: 1000 }), radarDemo: true });
const as = (t: string) => ({ Authorization: `Bearer ${t}` });
const made: string[] = [];
let restoreBeds: () => Promise<void> = async () => undefined;
let admin = "";

before(async () => {
  restoreBeds = await keepBeds();
  admin = await login(app, "radar@obhoy.test", ADMIN_PASSWORD);
});
after(async () => {
  await prisma.case.deleteMany({ where: { code: { in: made } } });
  await restoreBeds();
  await prisma.$disconnect();
});

type Live = { total: number; byLevel: Record<string, number | null>; districts: { districtId: string; count: number }[]; others: number };

describe("GET /radar/live", () => {
  it("adds open cases up by district, shows only districts with 5 or more, and nothing about a case", async () => {
    const area = await prisma.area.findUniqueOrThrow({ where: { id: "aftabnagar" }, select: { districtId: true } });
    const before = (await request(app).get("/radar/live").set(as(admin))).body as Live;
    const shownBefore = before.districts.find((d) => d.districtId === area.districtId)?.count ?? 0;

    for (let i = 0; i < PRIVACY_MIN + 1; i++) {
      const res = await request(app)
        .post("/cases")
        .send({
          type: "other", lang: "en", lat: 23.7667, lng: 90.4469, areaId: "aftabnagar", phone: "01009990004", consent: true,
          danger: { "other.unconscious": false, "other.bleeding": false, "other.severe": false },
        });
      assert.equal(res.status, 201, JSON.stringify(res.body));
      made.push(res.body.code);
    }

    const res = await request(app).get("/radar/live").set(as(admin));
    assert.equal(res.status, 200);
    const live = res.body as Live;
    assert.equal(live.total, before.total + PRIVACY_MIN + 1);
    const mine = live.districts.find((d) => d.districtId === area.districtId);
    assert.ok(mine && mine.count >= Math.max(PRIVACY_MIN + 1, shownBefore + PRIVACY_MIN + 1));
    assert.ok(live.districts.every((d) => d.count >= PRIVACY_MIN), "no district under 5 on its own");
    for (const n of Object.values(live.byLevel)) assert.ok(n === null || n >= PRIVACY_MIN);
    assert.equal(live.districts.reduce((n, d) => n + d.count, 0) + live.others, live.total, "everything is counted once");
    const text = JSON.stringify(live);
    for (const code of made) assert.ok(!text.includes(code));
    assert.ok(!text.includes("01009990004") && !text.includes("23.7667"), "no phone or place");
  });

  it("a closed case is not live", async () => {
    const before = ((await request(app).get("/radar/live").set(as(admin))).body as Live).total;
    await prisma.case.update({ where: { code: made[0]! }, data: { status: "no_answer", closedAt: new Date() } });
    const now = ((await request(app).get("/radar/live").set(as(admin))).body as Live).total;
    assert.equal(now, before - 1);
  });

  it("is for planners only", async () => {
    assert.equal((await request(app).get("/radar/live")).status, 401);
    const staff = await login(app, "ekota@obhoy.test", STAFF_PASSWORD);
    assert.equal((await request(app).get("/radar/live").set(as(staff))).status, 403);
  });
});

describe("GET /radar/hospitals", () => {
  it("gives each hospital's point for the map", async () => {
    const res = await request(app).get("/radar/hospitals").set(as(admin));
    assert.equal(res.status, 200);
    assert.ok(res.body.hospitals.length > 0);
    for (const h of res.body.hospitals) assert.ok(typeof h.lat === "number" && typeof h.lng === "number");
  });
});
