// Obhoy Radar demo data. EVERYTHING HERE IS FICTIONAL and marked as demo:
// the hospitals (hospitals.demo = true), their ICU beds and the 8 weeks of
// district history (district_days.demo = true). Radar shows it only while
// RADAR_DEMO=1. Help never matches a demo hospital, none has a desk login and
// none ever receives a case.
//
// It never wipes anything else: it upserts the 8 divisions and 64 districts,
// then replaces only the demo hospitals and the demo history. The real seeded
// hospitals (Merul and the others) are left alone and count as real on Radar.
// The numbers are worked out around them, so the national figures land near
// the design picture (about 86 ICU beds short, 9 more than last week).
//
//   npm run db:seed-radar

import { prisma } from "../src/db.js";
import { DISTRICTS, DIVISIONS } from "../src/lib/bdDistricts.js";
import { ICU_TYPES, REPORTING_MS, daysAgo, dhakaDay } from "../src/lib/radar.js";
import type { EmergencyType, HospitalKind, Prisma } from "../src/generated/prisma/client.js";

/** Same numbers every run. */
function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(20261218);
const between = (lo: number, hi: number) => lo + Math.floor(rand() * (hi - lo + 1));

/** Split `total` into `n` whole parts, each at least `min`. */
function split(total: number, n: number, min = 0): number[] {
  if (n <= 0) return [];
  const base = Math.min(min, Math.floor(total / n));
  const parts = Array(n).fill(base);
  let left = total - base * n;
  const w = parts.map(() => 0.3 + rand());
  const ws = w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < n && left > 0; i++) {
    const add = Math.min(left, Math.floor((left * w[i]!) / ws));
    parts[i] += add;
  }
  left = total - parts.reduce((a, b) => a + b, 0);
  for (let i = 0; left > 0; i = (i + 1) % n, left--) parts[i] += 1;
  return parts;
}

// ---------------------------------------------------------------- the picture's figures

/** ICU beds short now, and the change since last week (only where the picture shows one). */
const SHORT: Record<string, [now: number, sinceLastWeek?: number]> = {
  // Dhaka division: 40
  tangail: [1], kishoreganj: [9, 3], gazipur: [5, 1], narsingdi: [2, -1], dhaka: [7, 2], narayanganj: [3, 1],
  faridpur: [6, 2], munshiganj: [2], madaripur: [4, 1], shariatpur: [1],
  // Chattogram 15, Barishal 9, Rajshahi 8, Sylhet 6, Rangpur 4, Khulna 3, Mymensingh 1
  chattogram: [6], cumilla: [4], coxsbazar: [2], noakhali: [2], feni: [1],
  barishal: [6], patuakhali: [2], pirojpur: [1],
  rajshahi: [4], bogura: [2], sirajganj: [2],
  sylhet: [5], sunamganj: [1],
  rangpur: [2], kurigram: [1], dinajpur: [1],
  jashore: [2], satkhira: [1],
  jamalpur: [1],
};
/** Nothing reported in 24 hours. */
const NO_DATA = new Set(["rajbari", "khagrachhari", "bhola", "habiganj"]);
/** ICU 90% or more full. */
const FULL = new Set(["kishoreganj", "gazipur", "dhaka"]);
/** Spare ICU beds beyond their own need: where patients can be sent meanwhile. */
const SPARE: Record<string, number> = { mymensingh: 6, manikganj: 3, khulna: 5, jhenaidah: 3, rangamati: 3, moulvibazar: 4, naogaon: 3, lalmonirhat: 3 };
/** Free ICU beds in the larger districts (the rest get a few). */
const FREE: Record<string, number> = { dhaka: 28, chattogram: 14, gazipur: 6, narayanganj: 8, sylhet: 9, rajshahi: 9, khulna: 11, cumilla: 7, mymensingh: 10, rangpur: 7, barishal: 8, bogura: 6, kishoreganj: 3 };
/** Hospitals per district, real ones included (351 in all). */
const HOSPITALS: Record<string, number> = { dhaka: 18, chattogram: 14, gazipur: 9, narayanganj: 9, sylhet: 9, rajshahi: 9, khulna: 9, cumilla: 9, mymensingh: 9, rangpur: 8, barishal: 8, bogura: 7 };
const TOTAL_HOSPITALS = 351;
/** Emergencies Obhoy couldn't place in the last 7 days (41 in all). */
const UNPLACED: Record<string, number> = {
  dhaka: 11, kishoreganj: 7, faridpur: 5, gazipur: 2, narayanganj: 2, tangail: 1, madaripur: 1,
  chattogram: 3, cumilla: 2, barishal: 2, sylhet: 2, rajshahi: 1, rangpur: 1, khulna: 1,
};
/** Mostly the types that need an ICU bed, as in the picture. */
const UNPLACED_TYPES: [EmergencyType, number][] = [["heart", 9], ["stroke", 7], ["child", 6], ["injury", 4], ["other", 3], ["burns", 1], ["poisoning", 1]];
const DAYS = 56; // the 28-day window, 4 weeks back

// Made-up names: a flower or bird and a kind of place. Not real hospitals.
const WORDS: [string, string][] = [
  ["Shapla", "শাপলা"], ["Kadam", "কদম"], ["Shimul", "শিমুল"], ["Bokul", "বকুল"], ["Hasnahena", "হাসনাহেনা"], ["Krishnachura", "কৃষ্ণচূড়া"],
  ["Palash", "পলাশ"], ["Rajanigandha", "রজনীগন্ধা"], ["Doel", "দোয়েল"], ["Shalik", "শালিক"], ["Moyna", "ময়না"], ["Machranga", "মাছরাঙা"],
  ["Bulbuli", "বুলবুলি"], ["Chandana", "চন্দনা"], ["Kokil", "কোকিল"], ["Togor", "টগর"], ["Joba", "জবা"], ["Beli", "বেলি"],
  ["Kamini", "কামিনী"], ["Shiuli", "শিউলি"], ["Champa", "চাঁপা"], ["Malati", "মালতী"],
];
const PLACES: [string, string][] = [
  ["Care Point", "কেয়ার পয়েন্ট"], ["Health Home", "হেলথ হোম"], ["Life Centre", "লাইফ সেন্টার"], ["Seba Clinic", "সেবা ক্লিনিক"], ["Arogya Hospital", "আরোগ্য হাসপাতাল"],
];

function pickTypes(n: number): Partial<Record<EmergencyType, number>> {
  const total = UNPLACED_TYPES.reduce((a, [, w]) => a + w, 0);
  const out: Partial<Record<EmergencyType, number>> = {};
  for (let i = 0; i < n; i++) {
    let x = rand() * total;
    const t = UNPLACED_TYPES.find(([, w]) => (x -= w) < 0)?.[0] ?? "heart";
    out[t] = (out[t] ?? 0) + 1;
  }
  return out;
}

async function main() {
  const now = new Date();
  const today = dhakaDay(now);

  // Divisions and districts: added or given their division; nothing removed.
  for (const v of DIVISIONS) await prisma.division.upsert({ where: { id: v.id }, create: { ...v }, update: {} });
  for (const d of DISTRICTS) {
    await prisma.district.upsert({ where: { id: d.id }, create: d, update: { divisionId: d.divisionId } });
  }

  await prisma.districtDay.deleteMany({ where: { demo: true } });
  await prisma.hospital.deleteMany({ where: { demo: true } }); // cascades to their units

  // The real hospitals and real cases stay as they are; the demo fills in around them.
  const real = await prisma.hospital.findMany({ where: { demo: false }, select: { districtId: true, units: { where: { unit: "icu" }, select: { totalBeds: true, freeBeds: true } } } });
  const realCases = await prisma.case.findMany({
    where: { createdAt: { gte: new Date(today.getTime() - (DAYS + 1) * 86_400_000) }, districtId: { not: null }, type: { in: ICU_TYPES } },
    select: { districtId: true, createdAt: true },
  });
  const realIcu = (id: string) => real.filter((h) => h.districtId === id).flatMap((h) => h.units);
  const real28 = (id: string, k: number) =>
    realCases.filter((c) => c.districtId === id && daysAgo(c.createdAt, today) >= 7 * k && daysAgo(c.createdAt, today) < 7 * k + 28).length;

  // Hospital counts: the picture's larger districts as given, the rest share what is left.
  const fixed = Object.values(HOSPITALS).reduce((a, b) => a + b, 0);
  const others = DISTRICTS.filter((d) => !(d.id in HOSPITALS));
  const rest = split(TOTAL_HOSPITALS - fixed, others.length, 3);
  const hospitalsIn = new Map(DISTRICTS.map((d) => [d.id, HOSPITALS[d.id] ?? rest[others.indexOf(d)]!]));

  let phone = 7_000_000;
  let demoHospitals = 0;
  let reportingHospitals = 0;
  const days: Prisma.DistrictDayCreateManyInput[] = [];

  for (const d of DISTRICTS) {
    const realBeds = realIcu(d.id);
    const realFree = realBeds.reduce((a, u) => a + u.freeBeds, 0);
    const realTotal = realBeds.reduce((a, u) => a + u.totalBeds, 0);
    const realCount = real.filter((h) => h.districtId === d.id).length;
    const n = Math.max(1, hospitalsIn.get(d.id)! - realCount);

    const [shortNow, delta = 0] = SHORT[d.id] ?? [0];
    const spare = SPARE[d.id] ?? between(0, 2);
    const free = Math.max(realFree, FREE[d.id] ?? between(2, 6));
    const occupancy = FULL.has(d.id) ? 0.905 + rand() * 0.03 : 0.55 + rand() * 0.3;
    const total = Math.max(realTotal + n, Math.round(free / (1 - occupancy)));
    const demoFree = free - realFree;
    const demoTotal = Math.max(demoFree, total - realTotal);

    // Short each week back: last week from the picture's change, earlier weeks a little lower.
    const shorts = [shortNow, Math.max(0, shortNow - delta)];
    for (let k = 2; k <= 4; k++) shorts.push(Math.max(0, shorts[k - 1]! - (shorts[k - 1]! > 2 && rand() < 0.45 ? between(1, 2) : 0)));
    const needs = shorts.map((s) => (s > 0 ? free + s : Math.max(0, free - (shortNow > 0 ? 1 : spare))));
    // Demo ICU-type emergencies per 28-day window, real ones taken off.
    const D = needs.map((need, k) => Math.max(0, 4 * need - real28(d.id, k)));
    const W: number[] = Array(8).fill(0);
    const q = Math.floor(D[4]! / 4);
    W[7] = W[6] = W[5] = q;
    W[4] = D[4]! - 3 * q;
    for (let k = 3; k >= 0; k--) W[k] = Math.max(0, D[k]! - W[k + 1]! - W[k + 2]! - W[k + 3]!);

    // Couldn't place: this week and (a little fewer) the week before.
    const u7 = UNPLACED[d.id] ?? 0;
    const uPrev = Math.round(u7 * 0.85);
    const unplacedByDay = Array.from({ length: DAYS }, () => ({}) as Partial<Record<EmergencyType, number>>);
    for (const [from, count] of [[0, u7], [7, uPrev]] as const) {
      const perDay = split(count, 7);
      perDay.forEach((c, i) => (unplacedByDay[from + i] = pickTypes(c)));
    }

    // The demo hospitals.
    const reportShare = NO_DATA.has(d.id) ? 0 : 0.55 + rand() * 0.15;
    const beds = split(demoTotal, n, demoTotal >= n ? 1 : 0);
    const freeParts = split(demoFree, n);
    // No hospital may show more free beds than it has: move any excess to one with room.
    for (let i = 0; i < n; i++) {
      while (freeParts[i]! > beds[i]!) {
        const j = freeParts.findIndex((f, x) => f < beds[x]!);
        if (j < 0) break;
        freeParts[i]! -= 1;
        freeParts[j]! += 1;
      }
    }
    let reporting = 0;
    const words = [...WORDS].sort(() => rand() - 0.5);
    for (let i = 0; i < n; i++) {
      const [we, wb] = words[i % words.length]!;
      const [pe, pb] = PLACES[(i + d.id.length) % PLACES.length]!;
      const reports = !NO_DATA.has(d.id) && (i === 0 || rand() < reportShare);
      if (reports) reporting += 1;
      const updatedAt = reports ? new Date(now.getTime() - between(5, 23 * 60) * 60_000) : new Date(now.getTime() - REPORTING_MS - between(60, 5 * 24 * 60) * 60_000);
      const id = `demo-${d.id}-${i + 1}`;
      await prisma.hospital.create({
        data: {
          id,
          demo: true,
          nameEn: `${we} ${pe}`,
          nameBn: `${wb} ${pb}`,
          kind: (rand() < 0.35 ? "government" : "private") as HospitalKind,
          districtId: d.id,
          addressEn: `${d.nameEn} (demo)`,
          addressBn: `${d.nameBn} (ডেমো)`,
          lat: d.lat + (rand() - 0.5) * 0.1,
          lng: d.lng + (rand() - 0.5) * 0.1,
          phone: `0100${phone++}`,
          units: {
            create: [
              ...(beds[i]! > 0 ? [{ unit: "icu" as const, totalBeds: beds[i]!, freeBeds: Math.min(beds[i]!, freeParts[i]!), updatedAt }] : []),
              { unit: "emergency" as const, totalBeds: between(4, 20), freeBeds: between(0, 4), updatedAt },
            ],
          },
        },
      });
      demoHospitals += 1;
    }
    reportingHospitals += reporting;

    const perDay = W.map((w) => split(w, 7));
    for (let ago = 0; ago < DAYS; ago++) {
      const dayNeed = perDay[Math.floor(ago / 7)]![ago % 7]!;
      days.push({
        districtId: d.id,
        day: new Date(today.getTime() - ago * 86_400_000),
        demo: true,
        icuBeds: demoTotal,
        icuFree: demoFree,
        icuNeed: dayNeed,
        hospitals: n,
        reporting,
        unplaced: unplacedByDay[ago]!,
      });
    }
  }

  await prisma.districtDay.createMany({ data: days });
  console.log(`Radar demo: ${DIVISIONS.length} divisions, ${DISTRICTS.length} districts, ${demoHospitals} demo hospitals (${reportingHospitals} reporting), ${days.length} demo district days.`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
