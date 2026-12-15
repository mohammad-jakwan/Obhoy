// Put every migration and the demo seed into one file for Supabase's SQL editor.
//
//   npm run sql:bundle     writes supabase/deploy/obhoy-setup.sql
//
// Paste that file into a new Supabase project once: SQL Editor -> New query -> Run.
// Postgres runs a pasted script as one transaction, so if anything fails, nothing
// is kept. Running it a second time fails at the first table and changes nothing.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SUPABASE = join(ROOT, 'supabase');
const migrations = readdirSync(join(SUPABASE, 'migrations'))
  .filter((f) => f.endsWith('.sql'))
  .sort();

const parts = [
  '-- Obhoy v2: database setup for a new Supabase project (made by web/scripts/sql-bundle.mjs).',
  '-- Paste all of it into SQL Editor -> New query, then click Run. Expected: "Success. No rows returned".',
  '-- Contents: ' + [...migrations, 'seed.sql'].join(', '),
  '',
];
for (const f of migrations) {
  parts.push(`-- ==== migrations/${f} ====`, readFileSync(join(SUPABASE, 'migrations', f), 'utf8').trim(), '');
}
parts.push('-- ==== seed.sql (fictional demo data) ====', readFileSync(join(SUPABASE, 'seed.sql'), 'utf8').trim(), '');
parts.push("-- Tell the Data API about the new functions now rather than in a few seconds.", "notify pgrst, 'reload schema';", '');

const out = join(SUPABASE, 'deploy', 'obhoy-setup.sql');
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, parts.join('\n'));
console.log(`Wrote ${out} (${migrations.length} migrations and the seed)`);
