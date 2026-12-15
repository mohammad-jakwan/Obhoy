// Apply the migrations and seed to a fresh in-memory Postgres (PGlite), then
// run the database checks. Usage: npm run db:check
import { openLocalDb, runChecks } from './lib/local-db.mjs';

const { db } = await openLocalDb({ log: (m) => console.log(m) });
const results = await runChecks(db);
const failed = results.filter((r) => !r.ok);
for (const r of results) {
  console.log(`${r.ok ? 'pass' : 'FAIL'}  ${r.name}${r.ok ? '' : `\n      ${r.error}`}`);
}
console.log(`\n${results.length - failed.length} of ${results.length} database checks passed.`);
await db.close();
process.exit(failed.length ? 1 : 0);
