// Adds the fictional demo doctors (prisma/doctors.ts) to a seeded database.
// Needs the 20261219200000_doctors migration. Touches only the doctors table.
//
//   npm run db:seed-doctors
import { prisma } from "../src/db.js";
import { seedDoctors } from "./doctors.js";

seedDoctors(prisma)
  .then((n) => console.log(`Seeded ${n} demo doctors.`))
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
