// The case flow against the seeded demo database, with a clock the tests move
// forward instead of waiting. Every case is deleted and every bed count put
// back afterwards.
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";
import request from "supertest";
import { createApp } from "../src/app.js";
import { LoginLimiter } from "../src/auth/loginLimiter.js";
import { CaseService } from "../src/cases/service.js";
import { CaseLimiter } from "../src/cases/caseLimiter.js";
import { stockLabel } from "../src/lib/catalog.js";
import type { Notifier } from "../src/notify.js";
import { STAFF_PASSWORD, keepBeds, login, prisma } from "./helpers.js";

let clock = new Date();
const sent: { to: string; event: string; payload: any }[] = [];
const notifier: Notifier = {
  toCase: (code, event, payload) => void sent.push({ to: `case:${code}`, event, payload }),
  toHospital: (id, event, payload) => void sent.push({ to: `hospital:${id}`, event, payload }),
  toRadar: (event, payload) => void sent.push({ to: "radar", event, payload }),
};
const service = new CaseService(prisma, { notifier, now: () => clock });
// Many non-red cases from one phone here; the case limit has its own tests.
const app = createApp({ prisma, limiter: new LoginLimiter(), cases: service, caseLimiter: new CaseLimiter({ perPhone: 1000, perIp: 1000 }) });

const made: string[] = [];
let restoreBeds: () => Promise<void> = async () => undefined;
const tokens = new Map<string, string>();

async function tokenFor(hospitalId: string) {
  if (!tokens.has(hospitalId)) tokens.set(hospitalId, await login(app, `${hospitalId}@obhoy.test`, STAFF_PASSWORD));
  return tokens.get(hospitalId)!;
}
const seconds = (s: number) => (clock = new Date(clock.getTime() + s * 1000));

/** "Something else", every danger question no, from Aftabnagar: 8 hospitals can take it. */
async function newCase(extra: Record<string, unknown> = {}) {
  const res = await request(app)
    .post("/cases")
    .send({
      type: "other", lang: "en", lat: 23.7667, lng: 90.4469, areaId: "aftabnagar", phone: "01009990002", consent: true,
      danger: { "other.unconscious": false, "other.bleeding": false, "other.severe": false },
      ...extra,
    });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  made.push(res.body.code);
  const c = await prisma.case.findUniqueOrThrow({ where: { code: res.body.code } });
  return { code: res.body.code as string, id: c.id, body: res.body };
}
const requestsOf = (caseId: string, round?: number) =>
  prisma.hospitalRequest.findMany({ where: { caseId, ...(round ? { round } : {}) }, orderBy: { rank: "asc" } });
const status = async (code: string) => (await request(app).get(`/cases/${code}`)).body;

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

describe("sending a case", () => {
  it("works out the level from the danger answers and asks the best 3 at once", async () => {
    const { code, id, body } = await newCase();
    assert.equal(body.level, "green");
    assert.equal(body.status, "asking");
    const round1 = await requestsOf(id, 1);
    assert.equal(round1.length, 3);
    assert.ok(round1.every((q) => q.status === "waiting" && q.deadline.getTime() - clock.getTime() === 180_000));
    const scores = round1.map((q) => q.score!);
    assert.deepEqual(scores, [...scores].sort((a, b) => b - a));

    // Pushed to the family and to each hospital asked, with the bell count.
    assert.ok(sent.some((m) => m.to === `case:${code}` && m.event === "case:status" && m.payload.round === 1));
    for (const q of round1) {
      assert.ok(sent.some((m) => m.to === `hospital:${q.hospitalId}` && m.event === "request:new"));
      assert.ok(sent.some((m) => m.to === `hospital:${q.hospitalId}` && m.event === "bell" && m.payload.unread >= 1));
      assert.ok(!JSON.stringify(sent.filter((m) => m.to.startsWith("hospital:"))).includes(code), "hospitals never get the case code");
    }
  });

  it("a yes answer makes it red with the call-999 note", async () => {
    const { code } = await newCase({ danger: { "other.unconscious": true } });
    const s = await status(code);
    assert.equal(s.level, "red");
    assert.equal(s.call999, true);
  });

  it("uses 20-second rounds in demo mode", async () => {
    const demo = new CaseService(prisma, { now: () => clock, demoMode: true });
    const { code } = await demo.create({ type: "other", lang: "bn", danger: {}, lat: 23.7667, lng: 90.4469 });
    made.push(code);
    const c = await prisma.case.findUniqueOrThrow({ where: { code } });
    assert.equal(c.roundSeconds, 20);
    assert.equal(c.roundDeadline!.getTime() - clock.getTime(), 20_000);
  });

  it("with no hospital within 40 km, tells the family plainly and shows 999", async () => {
    const { code } = await newCase({ lat: 23.2423, lng: 90.4348, areaId: "shariatpur" });
    const s = await status(code);
    assert.equal(s.status, "no_hospital");
    assert.equal(s.call999, true);
    assert.equal(s.notice.title.en, "No hospital within 40 km on Obhoy");
    assert.ok(s.nearestEr.hospital.nameEn);
  });
});

describe("the family's list of hospitals", () => {
  it("is in score order, every round, and each row says why it is there", async () => {
    const { id, code } = await newCase();
    for (let round = 1; round <= 3; round++) {
      const qs = await requestsOf(id, round);
      if (!qs.length) break;
      // Highest score first, as asked (rank) and as the family sees it.
      const scores = qs.map((q) => q.score!);
      assert.deepEqual(scores, [...scores].sort((a, b) => b - a), `round ${round}`);
      const s = await status(code);
      const shown = s.asked.filter((x: any) => x.round === round);
      assert.deepEqual(shown.map((x: any) => x.hospital.id), qs.map((q) => q.hospitalId));
      for (const x of shown) assert.ok(["nearest", "beds", "er", "next_nearest"].includes(x.reason), JSON.stringify(x.reason));
      assert.equal(shown.filter((x: any) => x.reason === "nearest").length, 1, "one nearest per round");
      // Move to the next round.
      seconds(s.roundSeconds + 1);
      await service.tick([id]);
    }
  });
});

describe("rounds", () => {
  it("a round that runs out asks the next 3; after 3 rounds the family is told plainly to call 999", async () => {
    const { code, id } = await newCase();

    seconds(179);
    assert.equal(await service.tick([id]), 0, "not yet");

    seconds(2);
    assert.equal(await service.tick([id]), 1);
    assert.ok((await requestsOf(id, 1)).every((q) => q.status === "timed_out"));
    const round2 = await requestsOf(id, 2);
    assert.equal(round2.length, 3);
    assert.ok(sent.some((m) => m.to === `hospital:${round2[0]!.hospitalId}` && m.event === "request:new"));

    seconds(181);
    await service.tick([id]);
    assert.equal((await requestsOf(id, 3)).length, 2, "the 8 hospitals that can take it, 3 + 3 + 2");

    seconds(181);
    await service.tick([id]);
    const s = await status(code);
    assert.equal(s.status, "no_answer");
    assert.equal(s.call999, true);
    assert.equal(s.notice.title.en, "No hospital answered in time");
    assert.equal(s.notice.body.bn, "এখনই ৯৯৯-এ কল করুন, আর নিচের সবচেয়ে কাছের জরুরি বিভাগে যান।");
    assert.ok(s.nearestEr);
    assert.deepEqual(
      s.timeline.map((e: { kind: string }) => e.kind),
      ["created", "round_sent", "round_timed_out", "round_sent", "round_timed_out", "round_sent", "round_timed_out", "no_answer"],
    );
    assert.equal((await requestsOf(id)).length, 8, "nobody asked twice");
  });

  it("Forward asks the next best hospital at once: its desk rings and the family sees it", async () => {
    const { code, id } = await newCase();
    const round1 = await requestsOf(id, 1);
    const plan = ((await prisma.case.findUniqueOrThrow({ where: { id } })).plan as unknown as { hospitalId: string }[]).map((p) => p.hospitalId);
    const q = round1[0]!;
    seconds(60);
    sent.length = 0;
    const res = await request(app).post(`/triage/requests/${q.id}/redirect`).set("Authorization", `Bearer ${await tokenFor(q.hospitalId)}`).send({ reason: "No ER bed right now" });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.asked, 1);

    const all = await requestsOf(id);
    assert.equal(all.length, 4);
    const next = all[3]!;
    assert.equal(next.hospitalId, plan[3], "the next best hospital in the plan");
    assert.equal(next.status, "waiting");
    assert.equal(next.round, 1);
    assert.equal(next.deadline.getTime() - clock.getTime(), 180_000, "its own full time to answer");
    assert.equal((await prisma.hospitalRequest.findUniqueOrThrow({ where: { id: q.id } })).status, "redirected");

    // The next desk rings at once; the forwarding desk is told its case changed.
    assert.ok(sent.some((e) => e.to === `hospital:${next.hospitalId}` && e.event === "request:new"));
    assert.ok(sent.some((e) => e.to === `hospital:${q.hospitalId}` && e.event === "request:changed"));
    const live = sent.find((e) => e.to === `case:${code}` && e.event === "case:status");
    assert.ok(live?.payload.asked.some((a: any) => a.hospital.id === next.hospitalId && a.status === "waiting"));
    const s = await status(code);
    assert.equal(s.status, "asking");
    assert.ok(s.asked.some((a: any) => a.status === "redirected" && a.redirectReason === "No ER bed right now"));
    assert.equal(new Date(s.roundDeadline).getTime(), next.deadline.getTime(), "the family's countdown runs to the last one asked");
  });

  it("after a forward, each request times out on its own; the next round waits for the last", async () => {
    const { id } = await newCase();
    const [q] = await requestsOf(id, 1);
    seconds(60);
    await request(app).post(`/triage/requests/${q!.id}/redirect`).set("Authorization", `Bearer ${await tokenFor(q!.hospitalId)}`).send({ reason: "Full" });
    const replacement = (await requestsOf(id))[3]!;

    seconds(121); // 181 s in: the two first-asked ran out, the replacement has 59 s left
    await service.tick([id]);
    const mid = await requestsOf(id);
    assert.deepEqual(mid.map((r) => r.status), ["redirected", "timed_out", "timed_out", "waiting"]);
    assert.equal((await prisma.case.findUniqueOrThrow({ where: { id } })).round, 1);

    seconds(60); // the replacement ran out too: round 2 goes out, without anyone asked twice
    await service.tick([id]);
    const after = await requestsOf(id);
    assert.equal((await prisma.hospitalRequest.findUniqueOrThrow({ where: { id: replacement.id } })).status, "timed_out");
    assert.equal(after.filter((r) => r.round === 2).length, 3);
    assert.equal(new Set(after.map((r) => r.hospitalId)).size, after.length, "nobody asked twice");
  });

  it("forwarding every hospital in a round keeps asking the next ones, best first", async () => {
    const { id } = await newCase();
    for (let i = 0; i < 3; i++) {
      const waiting = (await requestsOf(id)).filter((r) => r.status === "waiting" && r.round === 1);
      const q = waiting[0]!;
      const res = await request(app).post(`/triage/requests/${q.id}/redirect`).set("Authorization", `Bearer ${await tokenFor(q.hospitalId)}`).send({ reason: "No ER bed right now" });
      assert.equal(res.status, 200);
    }
    const all = await requestsOf(id);
    assert.equal(all.filter((r) => r.status === "redirected").length, 3);
    assert.equal(all.filter((r) => r.status === "waiting").length, 3);
    assert.deepEqual(all.map((r) => r.rank), all.map((_, i) => i + 1));
  });

  it("when every hospital forwards, the family is told none could take the patient, not that none answered", async () => {
    const { code, id } = await newCase();
    for (let i = 0; i < 20; i++) {
      const q = (await requestsOf(id)).find((r) => r.status === "waiting");
      if (!q) break;
      const res = await request(app).post(`/triage/requests/${q.id}/redirect`).set("Authorization", `Bearer ${await tokenFor(q.hospitalId)}`).send({ reason: "No ER bed right now" });
      assert.equal(res.status, 200, JSON.stringify(res.body));
    }
    const all = await requestsOf(id);
    assert.ok(all.length >= 4 && all.every((r) => r.status === "redirected"), "every hospital in the plan was asked and said no");
    assert.equal(new Set(all.map((r) => r.hospitalId)).size, all.length, "nobody asked twice");
    const s = await status(code);
    assert.equal(s.status, "no_answer");
    assert.equal(s.notice.title.en, "No hospital could take the patient");
    assert.equal(s.notice.title.bn, "কোনো হাসপাতাল রোগী নিতে পারেনি");
    assert.equal(s.call999, true);
  });

  it("a case that ran out of time still says no hospital answered in time", async () => {
    const { code, id } = await newCase();
    const [q] = await requestsOf(id, 1);
    await request(app).post(`/triage/requests/${q!.id}/redirect`).set("Authorization", `Bearer ${await tokenFor(q!.hospitalId)}`).send({ reason: "Full" });
    for (let i = 0; i < 6; i++) {
      seconds(181);
      await service.tick([id]);
    }
    const s = await status(code);
    assert.equal(s.status, "no_answer");
    assert.equal(s.notice.title.en, "No hospital answered in time");
  });
});

describe("first accept wins", () => {
  it("lets exactly one of three hospitals that accept at the same moment take the patient", async () => {
    const { code, id } = await newCase();
    const round1 = await requestsOf(id, 1);
    const auth = await Promise.all(round1.map((q) => tokenFor(q.hospitalId)));
    const before = await prisma.hospitalUnit.findMany({ where: { hospitalId: { in: round1.map((q) => q.hospitalId) }, unit: "emergency" } });

    const answers = await Promise.all(
      round1.map((q, i) =>
        request(app).post(`/triage/requests/${q.id}/accept`).set("Authorization", `Bearer ${auth[i]}`).send({ doctorName: `Dr. Test ${i}` }),
      ),
    );
    const won = answers.filter((r) => r.status === 200);
    const lost = answers.filter((r) => r.status === 409);
    assert.equal(won.length, 1, answers.map((r) => `${r.status} ${JSON.stringify(r.body)}`).join("; "));
    assert.equal(lost.length, 2);
    assert.ok(lost.every((r) => ["already_taken", "not_waiting"].includes(r.body.reason)));

    const after = await requestsOf(id, 1);
    const winner = after.find((q) => q.status === "accepted")!;
    assert.ok(after.filter((q) => q !== winner).every((q) => q.status === "withdrawn"));

    const c = await prisma.case.findUniqueOrThrow({ where: { id } });
    assert.equal(c.status, "accepted");
    assert.equal(c.acceptedHospitalId, winner.hospitalId);
    assert.equal(c.holdUntil!.getTime() - clock.getTime(), 30 * 60_000);

    // One bed taken, at the winner only.
    const nowBeds = await prisma.hospitalUnit.findMany({ where: { hospitalId: { in: round1.map((q) => q.hospitalId) }, unit: "emergency" } });
    for (const b of nowBeds) {
      const was = before.find((x) => x.hospitalId === b.hospitalId)!.freeBeds;
      assert.equal(b.freeBeds, b.hospitalId === winner.hospitalId ? was - 1 : was);
    }

    // The family sees who took them; the timer no longer moves the case.
    const s = await status(code);
    assert.equal(s.accepted.hospital.id, winner.hospitalId);
    assert.ok(s.accepted.doctorName.startsWith("Dr. Test"));
    seconds(200);
    assert.equal(await service.tick([id]), 0);
  });

  it("closes the case when the patient arrives", async () => {
    const { code, id } = await newCase();
    const [q] = await requestsOf(id, 1);
    const auth = { Authorization: `Bearer ${await tokenFor(q!.hospitalId)}` };
    assert.equal((await request(app).post(`/triage/requests/${q!.id}/accept`).set(auth).send({ doctorName: "Dr. Rahman" })).status, 200);
    seconds(600);
    assert.equal((await request(app).post(`/triage/requests/${q!.id}/arrived`).set(auth)).status, 200);
    const s = await status(code);
    assert.equal(s.status, "arrived");
    assert.ok(s.arrivedAt);
    seconds(3600);
    assert.equal(await service.tick([id]), 0, "an arrived patient's hold never runs out");
  });
});

describe("bed hold", () => {
  it("gives the bed back when 30 minutes pass without the patient", async () => {
    const { code, id } = await newCase();
    const [q] = await requestsOf(id, 1);
    const auth = { Authorization: `Bearer ${await tokenFor(q!.hospitalId)}` };
    const bedsBefore = (await prisma.hospitalUnit.findUniqueOrThrow({ where: { hospitalId_unit: { hospitalId: q!.hospitalId, unit: "emergency" } } })).freeBeds;
    await request(app).post(`/triage/requests/${q!.id}/accept`).set(auth).send({ doctorName: "Dr. Rahman" });

    seconds(29 * 60);
    assert.equal(await service.tick([id]), 0, "still held at 29 minutes");
    seconds(61);
    assert.equal(await service.tick([id]), 1);

    const s = await status(code);
    assert.equal(s.status, "hold_expired");
    assert.equal(s.notice.title.en, "The bed hold has ended");
    const bedsAfter = (await prisma.hospitalUnit.findUniqueOrThrow({ where: { hospitalId_unit: { hospitalId: q!.hospitalId, unit: "emergency" } } })).freeBeds;
    assert.equal(bedsAfter, bedsBefore, "the bed is free again");
    assert.ok(s.timeline.some((e: { kind: string }) => e.kind === "hold_expired"));
    assert.ok(sent.some((m) => m.to === `hospital:${q!.hospitalId}` && m.event === "request:changed"));
  });
});

describe("a bleeding danger word", () => {
  it("asks the blood group and needs a blood bank, like a bleeding yes", async () => {
    const { id } = await newCase({ freeText: "accident, onek rokto porche", bloodGroup: "A+" });
    const c = await prisma.case.findUniqueOrThrow({ where: { id } });
    assert.equal(c.red, true);
    assert.equal(c.bleeding, true);
    assert.equal(c.bloodGroup, "A_POS");
    // Every hospital asked has a working blood bank with a bag an A+ patient can take.
    for (const q of await requestsOf(id, 1)) {
      const bank = await prisma.equipment.findUnique({ where: { hospitalId_equipment: { hospitalId: q.hospitalId, equipment: "blood_bank" } } });
      assert.equal(bank?.working, true, q.hospitalId);
    }
  });
});

describe("accept checks again", () => {
  const accept = async (q: { id: string; hospitalId: string }) =>
    request(app).post(`/triage/requests/${q.id}/accept`).set("Authorization", `Bearer ${await tokenFor(q.hospitalId)}`).send({ doctorName: "Dr. Rahman" });

  it("the last bed went after the hospital was asked: refused, nothing changes, Forward still works", async () => {
    const { id } = await newCase();
    const [q] = await requestsOf(id, 1);
    const unit = { hospitalId_unit: { hospitalId: q!.hospitalId, unit: "emergency" as const } };
    await prisma.hospitalUnit.update({ where: unit, data: { freeBeds: 0 } });
    const res = await accept(q!);
    assert.equal(res.status, 409);
    assert.equal(res.body.reason, "no_longer");
    assert.deepEqual(res.body.missing, [{ kind: "bed", item: "emergency" }]);
    assert.match(res.body.error, /Forward/);
    assert.equal((await prisma.hospitalRequest.findUniqueOrThrow({ where: { id: q!.id } })).status, "waiting");
    assert.equal((await prisma.case.findUniqueOrThrow({ where: { id } })).status, "asking");
    assert.equal((await prisma.hospitalUnit.findUniqueOrThrow({ where: unit })).freeBeds, 0);
    const fwd = await request(app).post(`/triage/requests/${q!.id}/redirect`).set("Authorization", `Bearer ${await tokenFor(q!.hospitalId)}`).send({ reason: "No free bed" });
    assert.equal(fwd.status, 200);
  });

  it("blood the patient can get ran out after the hospital was asked: refused", async () => {
    const { id } = await newCase({ danger: { "other.unconscious": false, "other.bleeding": true, "other.severe": false }, bloodGroup: "AB+" });
    const [q] = await requestsOf(id, 1);
    const keep = await prisma.bloodStock.findMany({ where: { hospitalId: q!.hospitalId } });
    try {
      await prisma.bloodStock.updateMany({ where: { hospitalId: q!.hospitalId }, data: { bags: 0 } });
      const res = await accept(q!);
      assert.equal(res.status, 409);
      assert.equal(res.body.reason, "no_longer");
      assert.ok(res.body.missing.some((m: { kind: string; item: string }) => m.kind === "blood" && m.item === "AB+"));
    } finally {
      for (const b of keep) await prisma.bloodStock.update({ where: { hospitalId_bloodGroup: { hospitalId: b.hospitalId, bloodGroup: b.bloodGroup } }, data: { bags: b.bags, updatedAt: b.updatedAt } });
    }
  });

  it("equipment the patient needs stopped working after the hospital was asked: refused", async () => {
    const { id } = await newCase({ type: "heart", danger: { "heart.pain": false, "heart.spread": false, "heart.breath": false } });
    const [q] = await requestsOf(id, 1);
    const needed = await prisma.equipment.findMany({ where: { hospitalId: q!.hospitalId, working: true } });
    try {
      await prisma.equipment.updateMany({ where: { hospitalId: q!.hospitalId }, data: { working: false } });
      const res = await accept(q!);
      assert.equal(res.status, 409);
      assert.ok(res.body.missing.some((m: { kind: string }) => m.kind === "equipment"));
    } finally {
      for (const e of needed) await prisma.equipment.update({ where: { hospitalId_equipment: { hospitalId: e.hospitalId, equipment: e.equipment } }, data: { working: true, updatedAt: e.updatedAt } });
    }
  });

  it("a bed already missing when it was asked doesn't block: no bed is held, and none is given back", async () => {
    const { id } = await newCase();
    const [q] = await requestsOf(id, 1);
    const unit = { hospitalId_unit: { hospitalId: q!.hospitalId, unit: "emergency" as const } };
    await prisma.hospitalUnit.update({ where: unit, data: { freeBeds: 0 } });
    await prisma.hospitalRequest.update({ where: { id: q!.id }, data: { missing: [{ kind: "bed", item: "emergency" }] } });
    assert.equal((await accept(q!)).status, 200);
    const c = await prisma.case.findUniqueOrThrow({ where: { id } });
    assert.equal(c.acceptedUnit, "emergency", "only a unit the type lists");
    assert.equal(c.bedHeld, false);
    seconds(31 * 60);
    assert.equal(await service.tick([id]), 1);
    assert.equal((await prisma.hospitalUnit.findUniqueOrThrow({ where: unit })).freeBeds, 0, "no bed appears from nowhere");
  });
});

describe("Triage bell and family blood stock", () => {
  it("new requests raise the unread count and opening one clears it", async () => {
    const { id } = await newCase();
    const [q] = await requestsOf(id, 1);
    const auth = { Authorization: `Bearer ${await tokenFor(q!.hospitalId)}` };
    const before = (await request(app).get("/triage/requests").set(auth)).body.unread as number;
    assert.ok(before >= 1);
    const read = await request(app).post(`/triage/requests/${q!.id}/read`).set(auth);
    assert.equal(read.status, 200);
    assert.equal((await request(app).get("/triage/requests").set(auth)).body.unread, before - 1);
    assert.ok(sent.some((m) => m.to === `hospital:${q!.hospitalId}` && m.event === "bell" && m.payload.unread === before - 1));
  });

  it("shows the family the accepted hospital's stock for their blood group, with when it was updated", async () => {
    const { code, id } = await newCase({ danger: { "other.bleeding": true }, bloodGroup: "B+" });
    const [q] = await requestsOf(id, 1);
    await request(app)
      .post(`/triage/requests/${q!.id}/accept`)
      .set("Authorization", `Bearer ${await tokenFor(q!.hospitalId)}`)
      .send({ doctorName: "Dr. Rahman" });
    const s = await status(code);
    const stock = await prisma.bloodStock.findUnique({ where: { hospitalId_bloodGroup: { hospitalId: q!.hospitalId, bloodGroup: "B_POS" } } });
    assert.equal(s.bloodGroup, "B+");
    assert.equal(s.accepted.blood.group, "B+");
    assert.equal(s.accepted.blood.exactBags, stock?.bags ?? 0);
    assert.ok(s.accepted.blood.compatibleBags >= s.accepted.blood.exactBags);
    // The label follows every bag the patient can receive, like the matching.
    const compatible = await prisma.bloodStock.aggregate({
      where: { hospitalId: s.accepted.hospital.id, bloodGroup: { in: ["B_POS", "B_NEG", "O_POS", "O_NEG"] } },
      _sum: { bags: true },
    });
    assert.equal(s.accepted.blood.compatibleBags, compatible._sum.bags ?? 0);
    assert.equal(s.accepted.blood.label, stockLabel(s.accepted.blood.compatibleBags));
    assert.equal(new Date(s.accepted.blood.updatedAt).getTime(), stock!.updatedAt.getTime());
  });
});
