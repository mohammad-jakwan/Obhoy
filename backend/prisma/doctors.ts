// Fictional demo doctors (EVERY NAME IS MADE UP): one per specialty a seeded
// hospital lists, on duty when that specialty is, plus two emergency doctors
// (one on duty). Used by the main seed and by `npm run db:seed-doctors`, which
// adds them to an already seeded database without touching cases.
import type { PrismaClient, Specialty } from "../src/generated/prisma/client.js";

const FIRST = ["Nusrat", "Tanvir", "Farhana", "Rezaul", "Sadia", "Imran", "Mahfuza", "Arif", "Shirin", "Kamrul", "Tahmina", "Jahid", "Rumana", "Sohel", "Lamia", "Habib"];
const LAST = ["Karim", "Hossain", "Akter", "Rahman", "Islam", "Chowdhury", "Begum", "Sarkar", "Mollah", "Talukder", "Siddique", "Khan"];

/** Same names every run: picked by position, never at random. */
const nameAt = (i: number) => `Dr. ${FIRST[i % FIRST.length]} ${LAST[(i * 7 + 3) % LAST.length]}`;

/** Replaces the demo doctors of every real (non-demo) hospital. Returns how many were made. */
export async function seedDoctors(prisma: PrismaClient): Promise<number> {
  const hospitals = await prisma.hospital.findMany({
    where: { demo: false },
    orderBy: { id: "asc" },
    select: { id: true, specialists: { select: { specialty: true, onDuty: true }, orderBy: { specialty: "asc" } } },
  });
  let n = 0;
  const rows: { hospitalId: string; name: string; specialty: Specialty; onDuty: boolean }[] = [];
  for (const h of hospitals) {
    for (const s of h.specialists) rows.push({ hospitalId: h.id, name: nameAt(n++), specialty: s.specialty, onDuty: s.onDuty });
    rows.push({ hospitalId: h.id, name: nameAt(n++), specialty: "emergency_physician", onDuty: true });
    rows.push({ hospitalId: h.id, name: nameAt(n++), specialty: "emergency_physician", onDuty: false });
  }
  await prisma.$transaction([prisma.doctor.deleteMany({ where: { hospitalId: { in: hospitals.map((h) => h.id) } } }), prisma.doctor.createMany({ data: rows })]);
  return rows.length;
}
