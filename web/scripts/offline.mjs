// Offline mode: the whole of Obhoy on one laptop, with no accounts and no
// internet. One command:
//
//   npm run offline              database + app on http://localhost:3000
//   npm run offline -- --ai      also start the AI service from ../ai
//   npm run offline -- --keep    keep the data between runs (web/.offline-db)
//   npm run offline -- --lan     let phones on the same Wi-Fi open it
//   npm run offline -- --port 3001
//   npm run offline -- --ai-url http://127.0.0.1:8000   use an AI service you started yourself
//
// What it does: starts Postgres inside Node (PGlite), applies the same
// migrations and fictional seed as Supabase, runs the database checks, opens
// a local stand-in for Supabase's REST and sign-in endpoints, builds the app
// once if needed, and starts it. Ctrl+C stops everything.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:net';
import { openLocalDb, runChecks, callApi } from './lib/local-db.mjs';
import { startLocalSupabase } from './lib/local-supabase.mjs';

const WEB = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const AI = resolve(WEB, '../ai');
const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const PASSWORD = 'obhoy-demo';
const children = [];

function freePort(start) {
  return new Promise((ok) => {
    const s = createServer();
    s.once('error', () => ok(freePort(start + 1)));
    s.listen(start, '127.0.0.1', () => s.close(() => ok(start)));
  });
}

function run(cmd, cmdArgs, options) {
  const child = spawn(cmd, cmdArgs, { stdio: 'inherit', ...options });
  children.push(child);
  return child;
}

async function waitFor(url, seconds) {
  const until = Date.now() + seconds * 1000;
  while (Date.now() < until) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(1500) });
      if (r.ok) return true;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  return false;
}

function stopAll(code = 0) {
  for (const c of children) {
    try {
      c.kill();
    } catch {
      /* already gone */
    }
  }
  process.exit(code);
}
process.on('SIGINT', () => stopAll(0));
process.on('SIGTERM', () => stopAll(0));

console.log('\nObhoy v2 — offline mode (no internet, no accounts, fictional demo data)\n');

// 1. Database
console.log('Database: Postgres in Node (PGlite)');
const keep = flag('keep');
const { db, fresh } = await openLocalDb({ folder: keep ? join(WEB, '.offline-db') : null, log: console.log });
if (!fresh) console.log('  using the kept database in web/.offline-db');

// 2. Database checks (they roll themselves back)
const results = await runChecks(db);
const failed = results.filter((r) => !r.ok);
console.log(`  ${results.length - failed.length} of ${results.length} database checks passed`);
for (const f of failed) console.log(`  FAIL ${f.name}: ${f.error}`);

// 3. Local Supabase stand-in
const staff = (await callApi(db, 'api_staff_list', {})).staff;
const accounts = new Map(staff.map((s) => [s.email, PASSWORD]));
const serviceKey = randomBytes(24).toString('hex');
const anonKey = randomBytes(24).toString('hex');
const dbPort = await freePort(54321);
await startLocalSupabase({ db, port: dbPort, serviceKey, anonKey, accounts });
console.log(`  local REST and sign-in on http://127.0.0.1:${dbPort}`);

// 4. AI service (optional)
let aiUrl = opt('ai-url', '');
if (aiUrl) {
  console.log(`\nAI service: using ${aiUrl} (started by you)`);
} else if (flag('ai')) {
  const py = [join(AI, '.venv', 'Scripts', 'python.exe'), join(AI, '.venv', 'bin', 'python')].find(existsSync);
  if (!py) {
    console.log('\nAI service: not started — no ai/.venv yet. See HOW-TO-RUN.txt, step "AI service".');
  } else {
    const aiPort = await freePort(8000);
    console.log(`\nAI service: starting on http://127.0.0.1:${aiPort} (the first start trains the models, about a minute)`);
    run(py, ['-m', 'uvicorn', 'app.main:app', '--host', '127.0.0.1', '--port', String(aiPort)], { cwd: AI });
    if (await waitFor(`http://127.0.0.1:${aiPort}/`, 240)) {
      aiUrl = `http://127.0.0.1:${aiPort}`;
      console.log('  AI service is answering');
    } else {
      console.log('  AI service did not answer in time; the app will use its own estimates');
    }
  }
}

// 5. Build once, then start the app
const nextBin = join(WEB, 'node_modules', 'next', 'dist', 'bin', 'next');
if (!existsSync(join(WEB, '.next', 'BUILD_ID'))) {
  console.log('\nBuilding the app once (1–3 minutes)…');
  const build = run(process.execPath, [nextBin, 'build'], { cwd: WEB, env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1' } });
  const code = await new Promise((ok) => build.on('exit', ok));
  if (code !== 0) {
    console.log('The build failed. Fix the error above and run again.');
    stopAll(1);
  }
}

const port = await freePort(Number(opt('port', 3000)));
const host = flag('lan') ? '0.0.0.0' : '127.0.0.1';
const env = {
  ...process.env,
  NODE_ENV: 'production',
  NEXT_TELEMETRY_DISABLED: '1',
  SUPABASE_URL: `http://127.0.0.1:${dbPort}`,
  SUPABASE_SERVICE_ROLE_KEY: serviceKey,
  SUPABASE_ANON_KEY: anonKey,
  // Same keys under the newer names, so real keys left in this terminal are never used here.
  SUPABASE_SECRET_KEY: serviceKey,
  SUPABASE_PUBLISHABLE_KEY: anonKey,
  OBHOY_SESSION_SECRET: randomBytes(32).toString('hex'),
  OBHOY_MODE: 'offline',
  OBHOY_REALTIME: 'off',
  OBHOY_AI_URL: aiUrl,
};
const app = run(process.execPath, [nextBin, 'start', '-p', String(port), '-H', host], { cwd: WEB, env });
app.on('exit', (code) => stopAll(code ?? 0));
await waitFor(`http://127.0.0.1:${port}/api/health`, 90);

const lan = flag('lan')
  ? Object.values(networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => i.address)
  : [];
const base = `http://localhost:${port}`;
console.log(`
────────────────────────────────────────────────────────────────
 Obhoy is running (offline). All data is fictional.

 Obhoy Help   (families)          ${base}/bn      English: ${base}/en
 Obhoy Triage (hospitals)         ${base}/bn/desk
 Obhoy Radar  (health officials)  ${base}/bn/planner
${lan.map((ip) => ` On a phone on the same Wi-Fi:     http://${ip}:${port}/bn`).join('\n')}
 AI service: ${aiUrl ? `on (${aiUrl})` : 'off — the app uses its own estimates (start with --ai)'}
 Demo mode: hospitals get 20 seconds to answer instead of 3 minutes.

 Sign-in (password for every account: ${PASSWORD})
${staff.map((s) => `   ${s.role === 'radar' ? 'Radar ' : 'Triage'}  ${s.email.padEnd(26)} ${s.display_name}`).join('\n')}

 Press Ctrl+C to stop.
────────────────────────────────────────────────────────────────
`);
