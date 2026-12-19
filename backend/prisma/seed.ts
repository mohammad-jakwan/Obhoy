// Obhoy demo data. EVERYTHING HERE IS FICTIONAL: the hospitals, their beds,
// doctors on duty, equipment, blood and antivenom stock, prices, ER load, the
// ambulances and drivers. Every phone number is in the made-up 0100 range,
// which no Bangladeshi operator uses.
//
// The data, kinds and locations come from the v2 demo (origin/v2-archive:
// supabase/seed.sql), under new made-up names. New for the rebuild: antivenom
// stock, ECG / cath lab / ventilator / atropine, prices for snakebite and poisoning.
//
// Running the seed WIPES the demo tables. Login passwords come from
// backend/.env (DEMO_STAFF_PASSWORD for every hospital desk, DEMO_ADMIN_PASSWORD
// for Radar); they are stored only as hashes and never printed.
//
//   npx prisma db seed

import { prisma } from "../src/db.js";
import { hashPassword } from "../src/lib/password.js";
import { DISTRICTS, DIVISIONS } from "../src/lib/bdDistricts.js";
import { seedDoctors } from "./doctors.js";
import type {
  AmbulanceKind,
  BloodGroup,
  EmergencyType,
  EquipmentKind,
  HospitalKind,
  Specialty,
  Unit,
} from "../src/generated/prisma/client.js";

// ---------------------------------------------------------------- places

const districts = [
  { id: "dhaka", nameBn: "ঢাকা", nameEn: "Dhaka", lat: 23.7808, lng: 90.4 },
  { id: "narayanganj", nameBn: "নারায়ণগঞ্জ", nameEn: "Narayanganj", lat: 23.6238, lng: 90.5 },
  { id: "gazipur", nameBn: "গাজীপুর", nameEn: "Gazipur", lat: 24.0023, lng: 90.4264 },
  { id: "shariatpur", nameBn: "শরীয়তপুর", nameEn: "Shariatpur", lat: 23.2423, lng: 90.4348 },
  { id: "chattogram", nameBn: "চট্টগ্রাম", nameEn: "Chattogram", lat: 22.3569, lng: 91.7832 },
];

// Shariatpur and Agrabad have no hospital within 40 km, on purpose.
const areas = [
  { id: "aftabnagar", districtId: "dhaka", nameBn: "আফতাবনগর", nameEn: "Aftabnagar", lat: 23.7667, lng: 90.4469 },
  { id: "badda", districtId: "dhaka", nameBn: "বাড্ডা", nameEn: "Badda", lat: 23.7806, lng: 90.425 },
  { id: "mirpur10", districtId: "dhaka", nameBn: "মিরপুর ১০", nameEn: "Mirpur 10", lat: 23.8069, lng: 90.3687 },
  { id: "dhanmondi", districtId: "dhaka", nameBn: "ধানমন্ডি", nameEn: "Dhanmondi", lat: 23.7461, lng: 90.3742 },
  { id: "uttara", districtId: "dhaka", nameBn: "উত্তরা", nameEn: "Uttara", lat: 23.8759, lng: 90.3795 },
  { id: "jatrabari", districtId: "dhaka", nameBn: "যাত্রাবাড়ী", nameEn: "Jatrabari", lat: 23.7104, lng: 90.4349 },
  { id: "narayanganj", districtId: "narayanganj", nameBn: "নারায়ণগঞ্জ শহর", nameEn: "Narayanganj city", lat: 23.6238, lng: 90.5 },
  { id: "gazipur", districtId: "gazipur", nameBn: "গাজীপুর শহর", nameEn: "Gazipur city", lat: 23.9999, lng: 90.4203 },
  { id: "shariatpur", districtId: "shariatpur", nameBn: "শরীয়তপুর সদর", nameEn: "Shariatpur Sadar", lat: 23.2423, lng: 90.4348 },
  { id: "agrabad", districtId: "chattogram", nameBn: "আগ্রাবাদ, চট্টগ্রাম", nameEn: "Agrabad, Chattogram", lat: 22.326, lng: 91.812 },
].map((a, i) => ({ ...a, sort: i + 1 }));

// ---------------------------------------------------------------- hospitals

type Beds = Partial<Record<Unit, [total: number, free: number]>>;
type Blood = Partial<Record<"A+" | "A-" | "B+" | "B-" | "AB+" | "AB-" | "O+" | "O-", number>>;
type PriceRow = [deposit: number, min: number, max: number];

interface SeedHospital {
  id: string;
  nameBn: string;
  nameEn: string;
  kind: HospitalKind;
  districtId: string;
  addressBn: string;
  addressEn: string;
  lat: number;
  lng: number;
  phone: string;
  erLoad: number;
  pricesPublished: boolean;
  desk: string;
  units: Beds;
  /** true = on duty now, false = on the roster but not on duty. */
  specialists: Partial<Record<Specialty, boolean>>;
  /** true = working, false = broken. Left out = the hospital has none. */
  equipment: Partial<Record<EquipmentKind, boolean>>;
  blood: Blood;
  antivenomVials: number;
  prices: Partial<Record<EmergencyType, PriceRow>>;
}

const hospitals: SeedHospital[] = [
  {
    id: "merul", nameBn: "মেরুল হাসপাতাল", nameEn: "Merul Hospital", kind: "private", districtId: "dhaka",
    addressBn: "সি ব্লক, আফতাবনগর", addressEn: "Block C, Aftabnagar", lat: 23.774, lng: 90.45,
    phone: "01000000101", erLoad: 0.35, pricesPublished: true, desk: "Merul Hospital desk",
    units: { emergency: [4, 2], maternity: [6, 3] },
    specialists: { obstetrician: true, anaesthetist: false, medicine: true, emergency_physician: true },
    equipment: { operating_theatre: true, xray: true, blood_bank: true, ecg: true },
    blood: { "A+": 1, "B+": 2, "O+": 3, "O-": 0 },
    antivenomVials: 0,
    prices: { maternal: [8000, 20000, 35000], dengue: [3000, 8000, 20000], other: [2000, 3000, 10000] },
  },
  {
    id: "ekota", nameBn: "একতা ক্লিনিক", nameEn: "Ekota Clinic", kind: "private", districtId: "dhaka",
    addressBn: "রামপুরা, ডিআইটি রোডের পাশে", addressEn: "Rampura, by DIT Road", lat: 23.7613, lng: 90.421,
    phone: "01000000102", erLoad: 0.55, pricesPublished: true, desk: "Ekota Clinic desk",
    units: { emergency: [10, 4], icu: [8, 2], hdu: [6, 1], maternity: [12, 3], nicu: [6, 2], dengue: [10, 3] },
    specialists: {
      obstetrician: true, anaesthetist: true, surgeon: true, paediatrician: true, medicine: true,
      emergency_physician: true, cardiologist: false, neurologist: false,
    },
    equipment: { operating_theatre: true, xray: true, ct_scan: false, blood_bank: true, ecg: true, ventilator: true, atropine: true },
    blood: { "A+": 4, "A-": 1, "B+": 5, "B-": 1, "O+": 6, "O-": 2, "AB+": 2, "AB-": 0 },
    antivenomVials: 6,
    prices: {
      maternal: [10000, 25000, 45000], injury: [15000, 30000, 80000], child: [8000, 15000, 40000],
      dengue: [5000, 12000, 30000], snakebite: [10000, 20000, 60000], poisoning: [10000, 20000, 70000],
      other: [5000, 8000, 25000],
    },
  },
  {
    id: "manunited", nameBn: "ম্যান ইউনাইটেড হাসপাতাল", nameEn: "Man United Hospital", kind: "private", districtId: "dhaka",
    addressBn: "মধ্য বাড্ডা", addressEn: "Middle Badda", lat: 23.7795, lng: 90.4268,
    phone: "01000000103", erLoad: 0.45, pricesPublished: true, desk: "Man United Hospital desk",
    units: { maternity: [10, 4], nicu: [6, 2], emergency: [4, 1] },
    specialists: { obstetrician: true, anaesthetist: true, paediatrician: true },
    // No blood bank at all, on purpose: a bleeding mother must go elsewhere.
    equipment: { operating_theatre: true, xray: false },
    blood: {},
    antivenomVials: 0,
    prices: { maternal: [12000, 30000, 55000], child: [6000, 12000, 30000] },
  },
  {
    id: "dhakamedical", nameBn: "ঢাকা মেডিকেল হাসপাতাল", nameEn: "Dhaka Medical Hospital", kind: "government", districtId: "dhaka",
    addressBn: "মিরপুর ১০ গোলচত্বরের কাছে", addressEn: "Near Mirpur 10 roundabout", lat: 23.804, lng: 90.364,
    phone: "01000000104", erLoad: 0.85, pricesPublished: true, desk: "Dhaka Medical Hospital desk",
    units: { picu: [10, 3], nicu: [12, 2], emergency: [8, 3] },
    specialists: { paediatrician: true, anaesthetist: true, surgeon: false },
    equipment: { operating_theatre: true, xray: true, blood_bank: true, ventilator: true },
    blood: { "A+": 3, "B+": 4, "O+": 5, "O-": 2, "AB+": 1 },
    antivenomVials: 4,
    prices: { child: [500, 2000, 8000], other: [300, 1000, 5000] },
  },
  {
    id: "triangle", nameBn: "ট্রায়াঙ্গেল হাসপাতাল", nameEn: "Triangle Hospital", kind: "private", districtId: "dhaka",
    addressBn: "রোড ২৭, ধানমন্ডি", addressEn: "Road 27, Dhanmondi", lat: 23.7425, lng: 90.379,
    phone: "01000000105", erLoad: 0.5, pricesPublished: true, desk: "Triangle Hospital desk",
    units: { ccu: [12, 3], icu: [8, 2], emergency: [6, 2] },
    specialists: { cardiologist: true, medicine: true, emergency_physician: true, anaesthetist: true },
    equipment: { operating_theatre: true, xray: true, blood_bank: true, ecg: true, cath_lab: true, ventilator: true },
    blood: { "A+": 2, "B+": 3, "O+": 4, "O-": 1 },
    antivenomVials: 0,
    prices: { heart: [30000, 60000, 250000], dengue: [8000, 15000, 40000], other: [8000, 10000, 30000] },
  },
  {
    id: "bluelife", nameBn: "ব্লু লাইফ হাসপাতাল", nameEn: "Blue Life Hospital", kind: "private", districtId: "dhaka",
    addressBn: "তেজগাঁও", addressEn: "Tejgaon", lat: 23.77, lng: 90.395,
    phone: "01000000106", erLoad: 0.6, pricesPublished: false, desk: "Blue Life Hospital desk",
    units: { icu: [6, 2], hdu: [8, 3], emergency: [4, 1] },
    specialists: { neurologist: true, medicine: true, emergency_physician: true },
    equipment: { ct_scan: true, xray: true, ecg: true, ventilator: true },
    blood: {},
    antivenomVials: 0,
    prices: { stroke: [25000, 50000, 200000], dengue: [8000, 15000, 40000], other: [8000, 10000, 30000] },
  },
  {
    id: "crescent", nameBn: "ক্রিসেন্ট মেডিকেল কলেজ", nameEn: "Crescent Medical College", kind: "government", districtId: "dhaka",
    addressBn: "যাত্রাবাড়ী", addressEn: "Jatrabari", lat: 23.715, lng: 90.431,
    phone: "01000000107", erLoad: 0.9, pricesPublished: true, desk: "Crescent Medical College desk",
    units: { emergency: [20, 6], icu: [10, 1], hdu: [8, 2], maternity: [20, 5], burn: [20, 4], dengue: [30, 8] },
    specialists: {
      burn_surgeon: true, surgeon: true, anaesthetist: true, obstetrician: true, medicine: true,
      emergency_physician: true, paediatrician: false, cardiologist: false, neurologist: false,
    },
    equipment: { operating_theatre: true, xray: true, ct_scan: false, blood_bank: true, ecg: true, ventilator: true, atropine: true },
    blood: { "A+": 8, "A-": 2, "B+": 10, "B-": 2, "O+": 12, "O-": 3, "AB+": 4, "AB-": 1 },
    antivenomVials: 40,
    prices: {
      maternal: [500, 3000, 12000], injury: [500, 3000, 15000], burns: [500, 5000, 30000],
      dengue: [200, 1500, 6000], snakebite: [0, 500, 4000], poisoning: [200, 2000, 10000], other: [200, 1000, 5000],
    },
  },
  {
    id: "farzi", nameBn: "ফারজি হাসপাতাল", nameEn: "Farzi Hospital", kind: "government", districtId: "narayanganj",
    addressBn: "চাষাড়া, নারায়ণগঞ্জ", addressEn: "Chashara, Narayanganj", lat: 23.62, lng: 90.501,
    phone: "01000000108", erLoad: 0.8, pricesPublished: true, desk: "Farzi Hospital desk",
    units: { emergency: [15, 5], icu: [6, 1], maternity: [15, 4], dengue: [20, 6], picu: [4, 1] },
    specialists: {
      obstetrician: true, anaesthetist: true, surgeon: true, medicine: true, emergency_physician: true,
      paediatrician: true, cardiologist: false,
    },
    equipment: { operating_theatre: true, xray: true, blood_bank: true, ecg: true, ventilator: true, atropine: true },
    blood: { "A+": 5, "B+": 6, "O+": 7, "O-": 2, "AB+": 2 },
    antivenomVials: 25,
    prices: {
      maternal: [500, 3000, 12000], injury: [500, 3000, 15000], child: [300, 2000, 8000],
      dengue: [200, 1500, 6000], snakebite: [0, 500, 4000], poisoning: [200, 2000, 10000], other: [200, 1000, 5000],
    },
  },
  {
    id: "buriganga", nameBn: "বুড়িগঙ্গা হাসপাতাল", nameEn: "Buriganga Hospital", kind: "government", districtId: "gazipur",
    addressBn: "জয়দেবপুর, গাজীপুর", addressEn: "Joydebpur, Gazipur", lat: 23.998, lng: 90.418,
    phone: "01000000109", erLoad: 0.75, pricesPublished: true, desk: "Buriganga Hospital desk",
    units: { emergency: [12, 4], icu: [6, 2], hdu: [6, 2], ccu: [4, 1], maternity: [10, 3], dengue: [12, 4] },
    specialists: {
      cardiologist: true, medicine: true, surgeon: true, anaesthetist: true, obstetrician: true,
      emergency_physician: true, neurologist: false,
    },
    equipment: { operating_theatre: true, xray: true, ct_scan: true, blood_bank: true, ecg: true, ventilator: true, atropine: true },
    blood: { "A+": 4, "B+": 5, "O+": 6, "O-": 1, "AB+": 1 },
    antivenomVials: 18,
    prices: {
      maternal: [500, 3000, 12000], injury: [500, 3000, 15000], heart: [1000, 5000, 30000],
      dengue: [200, 1500, 6000], snakebite: [0, 500, 4000], poisoning: [200, 2000, 10000], other: [200, 1000, 5000],
    },
  },
  {
    id: "shitolokkha", nameBn: "শীতলক্ষ্যা ক্লিনিক", nameEn: "Shitolokkha Clinic", kind: "private", districtId: "dhaka",
    addressBn: "সেক্টর ৭, উত্তরা", addressEn: "Sector 7, Uttara", lat: 23.873, lng: 90.398,
    phone: "01000000110", erLoad: 0.5, pricesPublished: true, desk: "Shitolokkha Clinic desk",
    units: { emergency: [8, 3], icu: [8, 2], hdu: [6, 2], dengue: [10, 4], maternity: [8, 2] },
    specialists: { medicine: true, emergency_physician: true, obstetrician: true, anaesthetist: true, surgeon: true },
    // Ventilator is broken and antivenom has run out: a snakebite here shows what it lacks.
    equipment: { operating_theatre: true, xray: true, blood_bank: true, ecg: true, ventilator: false, atropine: true },
    blood: { "A+": 3, "A-": 1, "B+": 4, "O+": 5, "O-": 1, "AB+": 1 },
    antivenomVials: 0,
    prices: {
      maternal: [15000, 35000, 60000], injury: [15000, 30000, 90000], dengue: [6000, 12000, 35000],
      poisoning: [12000, 25000, 80000], other: [6000, 8000, 25000],
    },
  },
];

const ambulances: { id: string; code: string; kind: AmbulanceKind; driverName: string; phone: string; baseLat: number; baseLng: number }[] = [
  { id: "a01", code: "AMB-01", kind: "ac_oxygen", driverName: "Rafiq Uddin", phone: "01000000201", baseLat: 23.76, baseLng: 90.451 },
  { id: "a02", code: "AMB-02", kind: "ac_oxygen", driverName: "Salam Mia", phone: "01000000202", baseLat: 23.781, baseLng: 90.46 },
  { id: "a03", code: "AMB-03", kind: "basic", driverName: "Jahid Hasan", phone: "01000000203", baseLat: 23.745, baseLng: 90.44 },
  { id: "a04", code: "AMB-04", kind: "icu", driverName: "Kamal Hossain", phone: "01000000204", baseLat: 23.807, baseLng: 90.369 },
  { id: "a05", code: "AMB-05", kind: "ac_oxygen", driverName: "Shahin Alam", phone: "01000000205", baseLat: 23.7465, baseLng: 90.3745 },
  { id: "a06", code: "AMB-06", kind: "basic", driverName: "Nurul Islam", phone: "01000000206", baseLat: 23.876, baseLng: 90.38 },
  { id: "a07", code: "AMB-07", kind: "ac_oxygen", driverName: "Babul Sheikh", phone: "01000000207", baseLat: 23.624, baseLng: 90.5 },
  { id: "a08", code: "AMB-08", kind: "basic", driverName: "Mizanur Rahman", phone: "01000000208", baseLat: 23.999, baseLng: 90.42 },
];

// ---------------------------------------------------------------- helpers

const BLOOD: Record<keyof Blood, BloodGroup> = {
  "A+": "A_POS", "A-": "A_NEG", "B+": "B_POS", "B-": "B_NEG",
  "AB+": "AB_POS", "AB-": "AB_NEG", "O+": "O_POS", "O-": "O_NEG",
};

/** Bed counts look last updated 5 to 120 minutes ago, the same on every run. */
function minutesAgo(key: string): Date {
  let h = 0;
  for (const c of key) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return new Date(Date.now() - (5 + (h % 115)) * 60_000);
}

function checkDemoPhone(phone: string, what: string) {
  if (!/^0100\d{7}$/.test(phone)) throw new Error(`${what}: demo phone ${phone} is not in the 0100 range`);
}

// ---------------------------------------------------------------- seed

// Checked before anything is wiped. The values are never printed.
const staffPassword = process.env.DEMO_STAFF_PASSWORD;
const adminPassword = process.env.DEMO_ADMIN_PASSWORD;

async function main() {
  const missingVars = [
    ...(staffPassword ? [] : ["DEMO_STAFF_PASSWORD"]),
    ...(adminPassword ? [] : ["DEMO_ADMIN_PASSWORD"]),
  ];
  if (!staffPassword || !adminPassword) {
    throw new Error(`Refusing to seed: set ${missingVars.join(" and ")} in backend/.env`);
  }
  for (const h of hospitals) checkDemoPhone(h.phone, h.id);
  for (const a of ambulances) checkDemoPhone(a.phone, a.id);

  // Wipe in foreign-key order. Cases cascade to requests and the timeline.
  await prisma.caseEvent.deleteMany();
  await prisma.hospitalRequest.deleteMany();
  await prisma.case.deleteMany();
  await prisma.massCasualty.deleteMany();
  await prisma.user.deleteMany();
  await prisma.ambulance.deleteMany();
  await prisma.hospital.deleteMany(); // cascades to units, stock, prices, ER load
  await prisma.area.deleteMany();
  await prisma.districtDay.deleteMany();
  await prisma.district.deleteMany();
  await prisma.division.deleteMany();

  // All 8 divisions and 64 districts (Radar shows every one). The five above keep
  // their own centre points, which the demo hospitals and areas were placed around.
  await prisma.division.createMany({ data: [...DIVISIONS] });
  const ours = new Map(districts.map((d) => [d.id, d]));
  await prisma.district.createMany({
    data: DISTRICTS.map(({ divisionId, ...d }) => ({ ...d, ...ours.get(d.id), divisionId })),
  });
  await prisma.area.createMany({ data: areas });

  await prisma.hospital.createMany({
    data: hospitals.map((h) => ({
      id: h.id, nameBn: h.nameBn, nameEn: h.nameEn, kind: h.kind, districtId: h.districtId,
      addressBn: h.addressBn, addressEn: h.addressEn, lat: h.lat, lng: h.lng, phone: h.phone,
      pricesPublished: h.pricesPublished,
    })),
  });

  await prisma.hospitalUnit.createMany({
    data: hospitals.flatMap((h) =>
      Object.entries(h.units).map(([unit, [totalBeds, freeBeds]]) => {
        if (freeBeds > totalBeds) throw new Error(`${h.id}/${unit}: more free beds than beds`);
        return { hospitalId: h.id, unit: unit as Unit, totalBeds, freeBeds, updatedAt: minutesAgo(h.id + unit) };
      }),
    ),
  });

  await prisma.specialist.createMany({
    data: hospitals.flatMap((h) =>
      Object.entries(h.specialists).map(([specialty, onDuty]) => ({ hospitalId: h.id, specialty: specialty as Specialty, onDuty })),
    ),
  });

  await prisma.equipment.createMany({
    data: hospitals.flatMap((h) =>
      Object.entries(h.equipment).map(([equipment, working]) => ({ hospitalId: h.id, equipment: equipment as EquipmentKind, working })),
    ),
  });

  await prisma.bloodStock.createMany({
    data: hospitals.flatMap((h) =>
      Object.entries(h.blood).map(([group, bags]) => ({ hospitalId: h.id, bloodGroup: BLOOD[group as keyof Blood], bags })),
    ),
  });

  await prisma.antivenomStock.createMany({
    data: hospitals.map((h) => ({ hospitalId: h.id, vials: h.antivenomVials })),
  });

  await prisma.price.createMany({
    data: hospitals.flatMap((h) =>
      Object.entries(h.prices).map(([type, [depositBdt, minBdt, maxBdt]]) => ({
        hospitalId: h.id, emergencyType: type as EmergencyType, depositBdt, minBdt, maxBdt,
      })),
    ),
  });

  await prisma.erLoad.createMany({
    data: hospitals.map((h) => ({ hospitalId: h.id, load: h.erLoad })),
  });

  await prisma.ambulance.createMany({ data: ambulances });

  // One Triage login per hospital (email = hospital id), all with the staff password.
  const logins: { login: string; email: string }[] = [];
  for (const h of hospitals) {
    const email = `${h.id}@obhoy.test`;
    await prisma.user.create({
      data: { role: "HOSPITAL_STAFF", email, displayName: h.desk, hospitalId: h.id, passwordHash: await hashPassword(staffPassword) },
    });
    logins.push({ login: h.nameEn, email });
  }

  // One ADMIN login for Obhoy Radar (health planners). Not tied to a hospital.
  await prisma.user.create({
    data: { role: "ADMIN", email: "radar@obhoy.test", displayName: "Health officials (demo)", passwordHash: await hashPassword(adminPassword) },
  });
  logins.push({ login: "Obhoy Radar (ADMIN)", email: "radar@obhoy.test" });

  // Fictional named doctors for the Doctors page and the pick on Accept.
  const doctors = await seedDoctors(prisma);
  console.log(`Seeded ${doctors} demo doctors.`);

  console.log(
    `Seeded ${districts.length} districts, ${areas.length} areas, ${hospitals.length} hospitals, ${ambulances.length} ambulances.`,
  );
  console.log("\nLogins (passwords: DEMO_STAFF_PASSWORD / DEMO_ADMIN_PASSWORD in backend/.env):\n");
  console.table(logins);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
