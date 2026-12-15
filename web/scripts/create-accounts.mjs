// Create the sign-in accounts on a real Supabase project: one Obhoy Triage
// login per hospital in the staff table, and the Obhoy Radar login.
// Each gets a new random password, printed once here and stored nowhere else.
//
//   node scripts/create-accounts.mjs              create the accounts that don't exist yet
//   node scripts/create-accounts.mjs --reset      also give existing accounts new passwords
//   node scripts/create-accounts.mjs --email-base you@gmail.com
//        if Supabase refuses the made-up @obhoy.test addresses: use you+nilachal@gmail.com,
//        you+radar@gmail.com and so on instead (the staff table is updated to match).
//        No email is sent to these addresses.
//
// Needs SUPABASE_URL and SUPABASE_SECRET_KEY (or the older SUPABASE_SERVICE_ROLE_KEY),
// from the environment or from web/.env.local. Offline mode doesn't need this.
import { existsSync, readFileSync } from 'node:fs';
import { randomInt } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mapEmail } from './lib/staff-email.mjs';

const WEB = join(dirname(fileURLToPath(import.meta.url)), '..');
const envFile = join(WEB, '.env.local');
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}
const url = (process.env.SUPABASE_URL ?? '').trim().replace(/\/+$/, '');
const key = (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
if (!url || !key) {
  console.error('Set SUPABASE_URL and SUPABASE_SECRET_KEY (in web/.env.local or the environment) first.');
  process.exit(1);
}
const args = process.argv.slice(2);
const reset = args.includes('--reset');
const baseAt = args.indexOf('--email-base');
const emailBase = baseAt >= 0 ? (args[baseAt + 1] ?? '').trim().toLowerCase() : '';
if (baseAt >= 0 && !/^[^@\s+]+@[^@\s]+\.[a-z]{2,}$/.test(emailBase)) {
  console.error('--email-base needs an address you own, without a "+", e.g. --email-base you@gmail.com');
  process.exit(1);
}
// New keys (sb_secret_...) go on the apikey header only; old JWT keys also go on Authorization.
const headers = { apikey: key, ...(key.startsWith('sb_') ? {} : { Authorization: `Bearer ${key}` }), 'content-type': 'application/json' };

function password() {
  const chars = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 16 }, () => chars[randomInt(chars.length)]).join('');
}

async function call(method, path, body) {
  let res;
  try {
    res = await fetch(`${url}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  } catch (e) {
    return { ok: false, status: 0, data: { msg: `could not reach ${url}: ${e.message}` } };
  }
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  return { ok: res.ok, status: res.status, data };
}

const why = (r) => {
  const d = r.data ?? {};
  return typeof d === 'string' ? d : d.msg || d.message || d.error_description || d.error || `HTTP ${r.status}`;
};
const alreadyExists = (r) => r.status === 422 && /already|exists|registered/i.test(`${r.data?.error_code ?? ''} ${why(r)}`);

const list = await call('POST', '/rest/v1/rpc/api_staff_list', { p: {} });
if (!list.ok) {
  console.error(`Could not read the staff table (${why(list)}).`);
  console.error('Check SUPABASE_URL and the secret key, and that the setup SQL ran without errors.');
  process.exit(1);
}
const staff = list.data.staff;

let existing = null;
async function findUserId(email) {
  if (!existing) {
    const r = await call('GET', '/auth/v1/admin/users?page=1&per_page=1000');
    existing = new Map((r.data?.users ?? []).map((u) => [String(u.email).toLowerCase(), u.id]));
  }
  return existing.get(email);
}

const rows = [];
let invalid = 0;
for (const s of staff) {
  let email = s.email;
  if (emailBase) {
    const target = mapEmail(s.email, emailBase);
    if (target !== s.email) {
      const moved = await call('POST', '/rest/v1/rpc/api_staff_set_email', { p: { from: s.email, to: target } });
      if (!moved.ok || moved.data?.ok !== true) {
        rows.push([s.role, s.email, '(failed)', `could not change the email: ${moved.data?.error ?? why(moved)}`]);
        continue;
      }
      email = target;
    }
  }
  const pw = password();
  const made = await call('POST', '/auth/v1/admin/users', { email, password: pw, email_confirm: true });
  if (made.ok) {
    rows.push([s.role, email, pw, 'created']);
    continue;
  }
  if (!alreadyExists(made)) {
    if (made.data?.error_code === 'email_address_invalid' || /invalid/i.test(why(made))) invalid += 1;
    rows.push([s.role, email, '(failed)', why(made)]);
    continue;
  }
  if (!reset) {
    rows.push([s.role, email, '(unchanged)', 'already exists']);
    continue;
  }
  const id = await findUserId(email);
  const upd = id ? await call('PUT', `/auth/v1/admin/users/${id}`, { password: pw }) : { ok: false };
  rows.push([s.role, email, upd.ok ? pw : '(failed)', upd.ok ? 'new password' : 'could not reset']);
}

console.log('\nObhoy sign-in accounts. Save the passwords now: they are not stored anywhere else.\n');
const width = Math.max(26, ...rows.map((r) => r[1].length + 1));
for (const [role, email, pw, note] of rows) {
  console.log(`  ${role === 'radar' ? 'Radar ' : 'Triage'}  ${email.padEnd(width)} ${pw.padEnd(18)} ${note}`);
}
console.log('');
if (invalid > 0 && !emailBase) {
  console.log('Supabase refused the made-up @obhoy.test addresses. Run this again with an address you own:');
  console.log('  node scripts/create-accounts.mjs --email-base you@gmail.com');
  console.log('The logins become you+nilachal@gmail.com and so on. No email is sent to them.\n');
}
if (rows.some((r) => r[2] === '(failed)')) process.exitCode = 1;
