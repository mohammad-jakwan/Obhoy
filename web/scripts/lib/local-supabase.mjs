// A small local stand-in for the two Supabase endpoints Obhoy uses, so the
// app talks to offline mode exactly as it talks to Supabase:
//   POST /rest/v1/rpc/<api_function>       (PostgREST: call a SQL function)
//   POST /auth/v1/token?grant_type=password (Supabase Auth: password sign-in)
// It listens on 127.0.0.1 only. There is no realtime here; the app falls back
// to polling.
import { createServer } from 'node:http';
import { randomUUID, timingSafeEqual } from 'node:crypto';
import { callApi } from './local-db.mjs';

function send(res, status, body) {
  const text = JSON.stringify(body);
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'content-length': Buffer.byteLength(text) });
  res.end(text);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > 1_000_000) {
        reject(new Error('body too large'));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function same(a, b) {
  const x = Buffer.from(String(a ?? ''));
  const y = Buffer.from(String(b ?? ''));
  return x.length === y.length && timingSafeEqual(x, y);
}

/**
 * @param {object} o
 * @param {import('@electric-sql/pglite').PGlite} o.db
 * @param {number} o.port
 * @param {string} o.serviceKey  key the server must send for /rest calls
 * @param {string} o.anonKey     key for sign-in calls
 * @param {Map<string,string>} o.accounts  email -> password (offline demo logins)
 */
export function startLocalSupabase({ db, port, serviceKey, anonKey, accounts }) {
  const users = new Map([...accounts].map(([email, password]) => [email.toLowerCase(), { id: randomUUID(), password }]));
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://127.0.0.1');
      const apikey = req.headers['apikey'];
      if (req.method === 'GET' && url.pathname === '/health') return send(res, 200, { ok: true });

      const rpc = url.pathname.match(/^\/rest\/v1\/rpc\/(api_[a-z_]+)$/);
      if (req.method === 'POST' && rpc) {
        if (!same(apikey, serviceKey)) return send(res, 401, { code: '42501', message: 'permission denied' });
        const body = JSON.parse((await readBody(req)) || '{}');
        try {
          const out = await callApi(db, rpc[1], body.p ?? {});
          return send(res, 200, out);
        } catch (err) {
          return send(res, 400, { code: err?.code ?? 'P0001', message: String(err?.message ?? err) });
        }
      }

      if (req.method === 'POST' && url.pathname === '/auth/v1/token' && url.searchParams.get('grant_type') === 'password') {
        if (!same(apikey, anonKey) && !same(apikey, serviceKey)) return send(res, 401, { message: 'Invalid API key' });
        const body = JSON.parse((await readBody(req)) || '{}');
        const email = String(body.email ?? '').trim().toLowerCase();
        const user = users.get(email);
        if (!user || !same(body.password, user.password)) {
          return send(res, 400, { error: 'invalid_grant', error_description: 'Invalid login credentials' });
        }
        return send(res, 200, {
          access_token: `offline-${randomUUID()}`,
          token_type: 'bearer',
          expires_in: 3600,
          user: { id: user.id, email, aud: 'authenticated', role: 'authenticated' },
        });
      }
      return send(res, 404, { message: 'not found' });
    } catch (err) {
      return send(res, 500, { message: String(err?.message ?? err) });
    }
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => resolve(server));
  });
}
