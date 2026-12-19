// Adds the fictional demo doctors (prisma/doctors.ts) to a seeded database.
// Needs the 20261219210000_doctors migration. Add-only: inserts into the
// doctors table, deletes and changes nothing, and skips hospitals that already have doctors.
//
//   npm run db:seed-doctors
import { prisma } from "../src/db.js";
import { seedDoctors } from "./doctors.js";

seedDoctors(prisma)
  .then((n) => console.log(n ? `Added ${n} demo doctors.` : "Every hospital already has doctors: nothing added."))
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
