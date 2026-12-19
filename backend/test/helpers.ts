// Shared test setup. Tests run against the seeded demo database (npx prisma
// db seed) and delete every case they create.
import request from "supertest";
import { prisma } from "../src/db.js";
import { createApp } from "../src/app.js";
import { LoginLimiter } from "../src/auth/loginLimiter.js";

export { prisma };

// Tests never call an outside AI: no LLM keys, and the word-based AI switched off.
// (src/ai has its own tests with fake providers.)
for (const k of ["OPENROUTER_API_KEY", "GEMINI_API_KEY", "GROQ_API_KEY", "CEREBRAS_API_KEY"]) delete process.env[k];
process.env.OBHOY_AI_URL = "";

export const STAFF_PASSWORD = must("DEMO_STAFF_PASSWORD");
export const ADMIN_PASSWORD = must("DEMO_ADMIN_PASSWORD");

function must(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`${name} must be set in backend/.env to run the tests`);
  return v;
}

/** A fresh app with its own attempt counter, so tests don't affect each other. */
export function newApp() {
  return createApp({ prisma, limiter: new LoginLimiter() });
}

export async function login(app: ReturnType<typeof newApp>, email: string, password: string): Promise<string> {
  const res = await request(app).post("/auth/login").send({ email, password });
  if (res.status !== 200) throw new Error(`login ${email} failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.token as string;
}

/** A demo case as a family would send it (fictional 0100 phone). */
export const sampleCase = {
  type: "maternal",
  lang: "bn",
  danger: { "maternal.bleeding": true, "maternal.faint": false },
  bloodGroup: "O+",
  lat: 23.774,
  lng: 90.45,
  areaId: "aftabnagar",
  phone: "01009990001",
  consent: true,
};

/**
 * Remember every hospital unit's free beds and update time, to put back after a
 * test. Only units that changed are written, with their old time, so a test run
 * leaves "beds updated" (Radar's reporting and coverage) exactly as it found it.
 */
export async function keepBeds() {
  const rows = await prisma.hospitalUnit.findMany({ select: { hospitalId: true, unit: true, freeBeds: true, updatedAt: true } });
  return async function restore() {
    const nowRows = await prisma.hospitalUnit.findMany({ select: { hospitalId: true, unit: true, freeBeds: true, updatedAt: true } });
    const was = new Map(rows.map((r) => [`${r.hospitalId}|${r.unit}`, r]));
    for (const r of nowRows) {
      const b = was.get(`${r.hospitalId}|${r.unit}`);
      if (!b || (b.freeBeds === r.freeBeds && b.updatedAt.getTime() === r.updatedAt.getTime())) continue;
      await prisma.hospitalUnit.update({
        where: { hospitalId_unit: { hospitalId: b.hospitalId, unit: b.unit } },
        data: { freeBeds: b.freeBeds, updatedAt: b.updatedAt },
      });
    }
  };
}
