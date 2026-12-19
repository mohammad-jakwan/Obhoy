// Scoring, the medical check, the plan and the danger levels. Pure: no database.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { assessDanger, stockLabel } from "../src/lib/catalog.js";
import { travelMinutes } from "../src/lib/geo.js";
import { buildPlan, medicalCheck, rankReasons, type CaseNeeds, type HospitalSnapshot } from "../src/lib/plan.js";
import { estimatePFree, suitability } from "../src/lib/score.js";

const NOW = new Date("2026-12-18T10:00:00Z");
const minutesAgo = (m: number) => new Date(NOW.getTime() - m * 60_000);

/** A hospital that can treat "other": emergency physician on duty, free ER beds. */
function hospital(id: string, lat: number, lng: number, o: Partial<HospitalSnapshot> = {}): HospitalSnapshot {
  return {
    id, lat, lng,
    erLoad: { load: 0.5 },
    units: [{ unit: "emergency", totalBeds: 10, freeBeds: 4, updatedAt: minutesAgo(10) }],
    specialists: [{ specialty: "emergency_physician", onDuty: true }],
    equipment: [],
    bloodStock: [],
    antivenom: null,
    ...o,
  };
}
const other: CaseNeeds = { type: "other", bleeding: false, bloodGroup: null, needsVentilator: false, needsAtropine: false };
const AT = { lat: 23.75, lng: 90.4 };

describe("Suitability Score", () => {
  it("is 0.5 x (1 - t/t_max) + 0.3 x p_free + 0.2 x (1 - ER load)", () => {
    assert.equal(suitability({ t: 0, tMax: 20, pFree: 1, erLoad: 0 }), 1);
    assert.equal(suitability({ t: 20, tMax: 20, pFree: 0, erLoad: 1 }), 0);
    assert.ok(Math.abs(suitability({ t: 10, tMax: 20, pFree: 0.5, erLoad: 0.25 }) - (0.25 + 0.15 + 0.15)) < 1e-9);
  });

  it("uses at least 10 minutes for t_max, and clamps out-of-range inputs", () => {
    assert.equal(suitability({ t: 5, tMax: 2, pFree: 0, erLoad: 1 }), 0.25);
    assert.equal(suitability({ t: -5, tMax: 20, pFree: 3, erLoad: -1 }), 1);
  });

  it("travel time is straight-line km x 1.35 at 15 km/h", () => {
    assert.equal(travelMinutes(10), 54);
  });

  it("bed chance falls as the count gets older and the trip longer, and is 0 with no free bed", () => {
    const base = { unit: "icu" as const, freeBeds: 2, totalBeds: 10, minutesSinceUpdate: 10, etaMin: 10 };
    assert.ok(estimatePFree(base) > estimatePFree({ ...base, minutesSinceUpdate: 300 }));
    assert.ok(estimatePFree(base) > estimatePFree({ ...base, etaMin: 120 }));
    assert.equal(estimatePFree({ ...base, freeBeds: 0 }), 0);
    assert.ok(estimatePFree(base) > 0.9 && estimatePFree(base) <= 1);
  });
});

describe("plan: who is asked, in which order", () => {
  it("ranks by score, never by cost, and asks 3 a round for up to 3 rounds", () => {
    const hs = Array.from({ length: 11 }, (_, i) => hospital(`h${String(i).padStart(2, "0")}`, AT.lat + 0.01 * (i + 1), AT.lng));
    const p = buildPlan(hs, AT, other, NOW);
    assert.equal(p.match, "full");
    assert.equal(p.plan.length, 9);
    const scores = p.plan.map((x) => x.score);
    assert.deepEqual(scores, [...scores].sort((a, b) => b - a));
    assert.equal(p.plan[0]!.hospitalId, "h00");
  });

  it("puts a quieter ER ahead of a slightly nearer, overloaded one", () => {
    const busy = hospital("busy", AT.lat + 0.005, AT.lng, { erLoad: { load: 1 } });
    const calm = hospital("calm", AT.lat + 0.008, AT.lng, { erLoad: { load: 0 } });
    assert.deepEqual(buildPlan([busy, calm], AT, other, NOW).plan.map((x) => x.hospitalId), ["calm", "busy"]);
  });

  it("names why each row is there: nearest, more free beds, quieter ER, or next nearest", () => {
    // Nearest first, a farther one with an empty ER, a farther one with more free beds, then a plain farther one.
    const near = hospital("near", AT.lat + 0.004, AT.lng, { units: [{ unit: "emergency", totalBeds: 10, freeBeds: 1, updatedAt: minutesAgo(120) }] });
    const quiet = hospital("quiet", AT.lat + 0.006, AT.lng, { erLoad: { load: 0 }, units: [{ unit: "emergency", totalBeds: 10, freeBeds: 1, updatedAt: minutesAgo(120) }] });
    const beds = hospital("beds", AT.lat + 0.007, AT.lng, { units: [{ unit: "emergency", totalBeds: 10, freeBeds: 8, updatedAt: minutesAgo(1) }] });
    const p = buildPlan([near, quiet, beds], AT, other, NOW);
    const why = Object.fromEntries(p.plan.map((x) => [x.hospitalId, x.reason]));
    assert.equal(why.near, "nearest");
    assert.equal(why.quiet, "er");
    assert.equal(why.beds, "beds");
    // Each round of 3 has its own nearest; a farther one no better on beds or ER is "next nearest".
    assert.deepEqual(
      rankReasons([
        { tMin: 5, pFree: 0.5, erLoad: 0.5 },
        { tMin: 9, pFree: 0.5, erLoad: 0.6 },
        { tMin: 7, pFree: 0.9, erLoad: 0.5 },
        { tMin: 12, pFree: 0.1, erLoad: 0.1 },
      ]),
      ["nearest", "next_nearest", "beds", "nearest"],
    );
  });

  it("the order is always the score's, whatever the reasons say", () => {
    const hs = Array.from({ length: 9 }, (_, i) =>
      hospital(`r${i}`, AT.lat + 0.006 * (i + 1), AT.lng + 0.002 * (i % 3), {
        erLoad: { load: (i * 37) % 10 / 10 },
        units: [{ unit: "emergency", totalBeds: 10, freeBeds: (i * 5) % 9, updatedAt: minutesAgo(5 + i * 13) }],
      }),
    );
    const p = buildPlan(hs, AT, other, NOW);
    const scores = p.plan.map((x) => x.score);
    assert.deepEqual(scores, [...scores].sort((a, b) => b - a));
    assert.ok(new Set(p.plan.map((x) => x.reason)).size > 1, "more than one kind of reason in this mix");
  });

  it("leaves out hospitals over 40 km, and with nobody in 40 km asks no one but names the nearest ER", () => {
    const far = hospital("far", AT.lat + 0.5, AT.lng); // ~55 km
    const p = buildPlan([far], AT, other, NOW);
    assert.equal(p.match, "none");
    assert.equal(p.plan.length, 0);
    assert.equal(p.nearestEr?.hospitalId, "far");
  });

  it("with no full match, asks the closest anyway, each labelled with what it lacks", () => {
    const noDoc = (id: string, d: number) => hospital(id, AT.lat + d, AT.lng, { specialists: [] });
    const p = buildPlan([noDoc("a", 0.01), noDoc("b", 0.02), noDoc("c", 0.03), noDoc("d", 0.04)], AT, other, NOW);
    assert.equal(p.match, "partial");
    assert.deepEqual(p.plan.map((x) => x.hospitalId), ["a", "b", "c", "d"]);
    assert.deepEqual(p.plan[0]!.missing, [{ kind: "specialist", item: "emergency_physician" }]);
  });

  it("a partial match keeps up to 9 in the plan, closest first, so a Forward has someone to ask next", () => {
    const noDoc = (id: string, d: number) => hospital(id, AT.lat + d, AT.lng, { specialists: [] });
    const many = Array.from({ length: 12 }, (_, i) => noDoc(`h${String(i).padStart(2, "0")}`, 0.01 * (12 - i)));
    const p = buildPlan(many, AT, other, NOW);
    assert.equal(p.match, "partial");
    assert.equal(p.plan.length, 9);
    const t = p.plan.map((x) => x.tMin);
    assert.deepEqual(t, [...t].sort((a, b) => a - b), "closest first");
    assert.deepEqual(p.plan.map((x) => x.hospitalId), ["h11", "h10", "h09", "h08", "h07", "h06", "h05", "h04", "h03"]);
  });

  it("snakebite needs antivenom in stock and an ICU or HDU bed", () => {
    const snake: CaseNeeds = { ...other, type: "snakebite" };
    const icu = [{ unit: "icu" as const, totalBeds: 4, freeBeds: 1, updatedAt: minutesAgo(5) }];
    assert.equal(medicalCheck(hospital("x", 0, 0, { units: icu, antivenom: { vials: 0 } }), snake).pass, false);
    assert.equal(medicalCheck(hospital("x", 0, 0, { units: icu, antivenom: { vials: 3 } }), snake).pass, true);
    // Drooping eyelids or trouble breathing add a ventilator.
    const neuro = medicalCheck(hospital("x", 0, 0, { units: icu, antivenom: { vials: 3 } }), { ...snake, needsVentilator: true });
    assert.deepEqual(neuro.missing, [{ kind: "equipment", item: "ventilator" }]);
  });

  it("bleeding needs a working blood bank with a bag the patient can receive", () => {
    const bleeding: CaseNeeds = { ...other, bleeding: true, bloodGroup: "A_NEG" };
    const bank = [{ equipment: "blood_bank" as const, working: true }];
    assert.equal(medicalCheck(hospital("x", 0, 0, { equipment: bank, bloodStock: [{ bloodGroup: "A_POS", bags: 5 }] }), bleeding).pass, false);
    assert.equal(medicalCheck(hospital("x", 0, 0, { equipment: bank, bloodStock: [{ bloodGroup: "O_NEG", bags: 1 }] }), bleeding).pass, true);
  });

  it("names a missing blood group as people read it (A-, not A_NEG)", () => {
    const bank = [{ equipment: "blood_bank" as const, working: true }];
    const check = (bloodGroup: CaseNeeds["bloodGroup"]) =>
      medicalCheck(hospital("x", 0, 0, { equipment: bank, bloodStock: [] }), { ...other, bleeding: true, bloodGroup }).missing;
    assert.deepEqual(check("A_NEG"), [{ kind: "blood", item: "A-" }]);
    assert.deepEqual(check("AB_POS"), [{ kind: "blood", item: "AB+" }]);
    assert.deepEqual(check(null), [{ kind: "blood", item: "unknown" }]);
  });
});

describe("danger level", () => {
  it("any yes is red", () => {
    const a = assessDanger("maternal", { "maternal.bleeding": true, "maternal.faint": false, "maternal.fits": false });
    assert.equal(a.level, "red");
    assert.equal(a.bleeding, true);
  });
  it("all no is green for an ordinary type, amber for a time-critical one or a skipped question", () => {
    assert.equal(assessDanger("dengue", { "dengue.belly": false, "dengue.bleeding": false, "dengue.shock": false, "dengue.urine": false }).level, "green");
    assert.equal(assessDanger("stroke", { "stroke.face": false, "stroke.arm": false, "stroke.speech": false, "stroke.balance": false }).level, "amber");
    assert.equal(assessDanger("dengue", { "dengue.belly": false }).level, "amber");
  });
  it("pesticide signs need a ventilator and atropine", () => {
    const a = assessDanger("poisoning", { "poisoning.pesticide": true });
    assert.equal(a.needsVentilator && a.needsAtropine, true);
  });
});

describe("blood stock label", () => {
  it("0 bags is None, 1 to 3 Limited, 4 or more Available", () => {
    assert.deepEqual([0, 1, 3, 4, 20].map(stockLabel), ["None", "Limited", "Limited", "Available", "Available"]);
  });
});
