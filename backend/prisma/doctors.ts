// Fictional demo doctors (EVERY NAME IS MADE UP): one per specialty a seeded
// hospital lists, on duty when that specialty is, plus two emergency doctors
// (one on duty). Used by the main seed and by `npm run db:seed-doctors`, which
// adds them to an already seeded database. Add-only: it never deletes or
// changes a row, and skips a hospital that already has doctors, so a rerun adds nothing.
import type { PrismaClient, Specialty } from "../src/generated/prisma/client.js";

const FIRST = ["Nusrat", "Tanvir", "Farhana", "Rezaul", "Sadia", "Imran", "Mahfuza", "Arif", "Shirin", "Kamrul", "Tahmina", "Jahid", "Rumana", "Sohel", "Lamia", "Habib"];
const LAST = ["Karim", "Hossain", "Akter", "Rahman", "Islam", "Chowdhury", "Begum", "Sarkar", "Mollah", "Talukder", "Siddique", "Khan"];

/** Same names every run: picked by position, never at random. */
const nameAt = (i: number) => `Dr. ${FIRST[i % FIRST.length]} ${LAST[(i * 7 + 3) % LAST.length]}`;

/** Adds demo doctors to every real (non-demo) hospital that has none yet. Returns how many were added. */
export async function seedDoctors(prisma: PrismaClient): Promise<number> {
  const hospitals = await prisma.hospital.findMany({
    where: { demo: false },
    orderBy: { id: "asc" },
    select: { id: true, _count: { select: { doctors: true } }, specialists: { select: { specialty: true, onDuty: true }, orderBy: { specialty: "asc" } } },
  });
  // Names follow each hospital's place in the list, so they are the same whichever hospitals are skipped.
  let n = 0;
  const rows: { hospitalId: string; name: string; specialty: Specialty; onDuty: boolean }[] = [];
  for (const h of hospitals) {
    const mine: typeof rows = [];
    for (const s of h.specialists) mine.push({ hospitalId: h.id, name: nameAt(n++), specialty: s.specialty, onDuty: s.onDuty });
    mine.push({ hospitalId: h.id, name: nameAt(n++), specialty: "emergency_physician", onDuty: true });
    mine.push({ hospitalId: h.id, name: nameAt(n++), specialty: "emergency_physician", onDuty: false });
    if (h._count.doctors === 0) rows.push(...mine);
  }
  if (rows.length) await prisma.doctor.createMany({ data: rows });
  return rows.length;
}
