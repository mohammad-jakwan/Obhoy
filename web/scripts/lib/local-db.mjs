// Offline mode's database: real Postgres compiled to WebAssembly (PGlite),
// running inside Node. It runs the same migrations, seed and checks as
// Supabase, so offline mode exercises the same SQL.
import { readFileSync, readdirSync, existsSync, mkdirSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';

const here = dirname(fileURLToPath(import.meta.url));
export const SUPABASE_DIR = resolve(here, '../../../supabase');

function read(...parts) {
  return readFileSync(join(SUPABASE_DIR, ...parts), 'utf8');
}

export function migrationFiles() {
  return readdirSync(join(SUPABASE_DIR, 'migrations'))
    .filter((f) => f.endsWith('.sql'))
    .sort();
}

/**
 * Open (or create) the local database. With a folder, data survives
 * restarts; without one, every start gets a fresh copy of the demo data.
 */
export async function openLocalDb({ folder = null, log = () => {} } = {}) {
  let fresh = true;
  if (folder) {
    fresh = !existsSync(join(folder, 'PG_VERSION'));
    mkdirSync(folder, { recursive: true });
  }
  const db = folder ? new PGlite(folder) : new PGlite();
  await db.waitReady;
  await db.exec("set timezone to 'Asia/Dhaka'");
  if (fresh) {
    await db.exec(read('offline', 'roles.sql'));
    for (const file of migrationFiles()) {
      log(`  migration ${file}`);
      await db.exec(read('migrations', file));
    }
    log('  seed.sql (fictional demo data)');
    await db.exec(read('seed.sql'));
  }
  return { db, fresh };
}

/** Call one api_* function, the same way PostgREST does on Supabase. */
export async function callApi(db, fn, payload) {
  if (!/^api_[a-z_]+$/.test(fn)) throw new Error(`not an api function: ${fn}`);
  const res = await db.query(`select public.${fn}($1::jsonb) as r`, [JSON.stringify(payload ?? {})]);
  return res.rows[0]?.r ?? null;
}

/**
 * Run supabase/tests/obhoy_checks.sql. The file is split at "-- check:"
 * markers so each check is reported on its own; the whole run sits inside
 * one transaction that is rolled back, so nothing is left behind.
 */
export async function runChecks(db) {
  const text = read('tests', 'obhoy_checks.sql');
  const body = text
    .replace(/^\s*begin;\s*$/m, '')
    .replace(/^\s*rollback;\s*$/m, '');
  const parts = body.split(/^-- check: /m);
  const setup = parts.shift();
  const checks = parts.map((p) => {
    const nl = p.indexOf('\n');
    return { name: p.slice(0, nl).trim(), sql: p.slice(nl + 1) };
  });
  const results = [];
  await db.exec('begin');
  try {
    await db.exec(setup);
    for (const c of checks) {
      try {
        await db.exec(`savepoint chk; ${c.sql}; release savepoint chk;`);
        results.push({ name: c.name, ok: true });
      } catch (err) {
        await db.exec('rollback to savepoint chk');
        results.push({ name: c.name, ok: false, error: String(err?.message ?? err) });
      }
    }
  } finally {
    await db.exec('rollback');
  }
  return results;
}
