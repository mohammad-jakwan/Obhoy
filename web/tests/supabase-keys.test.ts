import { afterEach, describe, expect, it, vi } from 'vitest';
import { keyHeaders, publishableKey, secretKey, supabaseUrl } from '../src/lib/supabase-keys';
import { rpc } from '../src/lib/db';
import { broadcast } from '../src/lib/realtime';
// @ts-expect-error plain .mjs helper without type declarations
import { mapEmail } from '../scripts/lib/staff-email.mjs';

const NAMES = ['SUPABASE_URL', 'SUPABASE_SECRET_KEY', 'SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_PUBLISHABLE_KEY', 'SUPABASE_ANON_KEY', 'OBHOY_REALTIME'];
const saved = Object.fromEntries(NAMES.map((n) => [n, process.env[n]]));

afterEach(() => {
  for (const n of NAMES) {
    if (saved[n] === undefined) delete process.env[n];
    else process.env[n] = saved[n];
  }
  vi.unstubAllGlobals();
});

function setEnv(vars: Record<string, string | undefined>) {
  for (const n of NAMES) delete process.env[n];
  for (const [k, v] of Object.entries(vars)) if (v !== undefined) process.env[k] = v;
}

describe('Supabase keys', () => {
  it('sends new opaque keys on the apikey header only', () => {
    expect(keyHeaders('sb_secret_abc123')).toEqual({ apikey: 'sb_secret_abc123' });
    expect(keyHeaders('sb_publishable_xyz')).toEqual({ apikey: 'sb_publishable_xyz' });
  });

  it('also sends old JWT keys as a bearer token', () => {
    expect(keyHeaders('eyJhbGciOi.x.y')).toEqual({ apikey: 'eyJhbGciOi.x.y', Authorization: 'Bearer eyJhbGciOi.x.y' });
  });

  it('prefers the new names and falls back to the old ones', () => {
    setEnv({ SUPABASE_SECRET_KEY: 'sb_secret_new', SUPABASE_SERVICE_ROLE_KEY: 'old', SUPABASE_ANON_KEY: 'anon-old' });
    expect(secretKey()).toBe('sb_secret_new');
    expect(publishableKey()).toBe('anon-old');
    setEnv({ SUPABASE_SERVICE_ROLE_KEY: 'old', SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_new' });
    expect(secretKey()).toBe('old');
    expect(publishableKey()).toBe('sb_publishable_new');
  });

  it('drops trailing slashes and spaces from the URL', () => {
    setEnv({ SUPABASE_URL: ' https://abc.supabase.co// ' });
    expect(supabaseUrl()).toBe('https://abc.supabase.co');
  });

  it('calls the database with the secret key in the right header', async () => {
    setEnv({ SUPABASE_URL: 'https://abc.supabase.co/', SUPABASE_SECRET_KEY: 'sb_secret_k' });
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    await rpc('api_areas');
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://abc.supabase.co/rest/v1/rpc/api_areas');
    expect(init.headers).toEqual({ apikey: 'sb_secret_k', 'content-type': 'application/json' });
  });

  it('broadcasts live updates with the secret key, not the public one', async () => {
    setEnv({ SUPABASE_URL: 'https://abc.supabase.co', SUPABASE_SECRET_KEY: 'sb_secret_k', SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_p' });
    const fetchMock = vi.fn(async () => new Response('{}', { status: 202 }));
    vi.stubGlobal('fetch', fetchMock);
    await broadcast(['obhoy-radar']);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://abc.supabase.co/realtime/v1/api/broadcast');
    expect((init.headers as Record<string, string>).apikey).toBe('sb_secret_k');
    expect(init.headers).not.toHaveProperty('Authorization');
  });
});

describe('staff login emails for --email-base', () => {
  it('turns a demo login into a sub-address of the team address', () => {
    expect(mapEmail('nilachal@obhoy.test', 'You@Gmail.com')).toBe('you+nilachal@gmail.com');
    expect(mapEmail('radar@obhoy.test', 'you@gmail.com')).toBe('you+radar@gmail.com');
  });

  it('changes nothing the second time', () => {
    expect(mapEmail('you+nilachal@gmail.com', 'you@gmail.com')).toBe('you+nilachal@gmail.com');
  });
});
