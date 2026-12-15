// Sign-in for Obhoy Triage and Obhoy Radar. The password is checked by
// Supabase Auth (or offline mode's stand-in); the staff table says which
// hospital or role the email belongs to. After that, the server keeps a
// signed, HTTP-only cookie for 12 hours.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';
import { rpc } from './db';
import { publishableKey, supabaseUrl } from './supabase-keys';

export const SESSION_COOKIE = 'obhoy_session';
const MAX_AGE_S = 12 * 60 * 60;

export interface Session {
  email: string;
  role: 'triage' | 'radar';
  hospital_id: string | null;
  display_name: string;
  exp: number;
}

function secret(): string {
  const s = process.env.OBHOY_SESSION_SECRET ?? '';
  if (s.length < 32) throw new Error('OBHOY_SESSION_SECRET must be at least 32 characters');
  return s;
}

function sign(body: string): string {
  return createHmac('sha256', secret()).update(body).digest('base64url');
}

export function encodeSession(s: Omit<Session, 'exp'>, now = Date.now()): string {
  const body = Buffer.from(JSON.stringify({ ...s, exp: Math.floor(now / 1000) + MAX_AGE_S })).toString('base64url');
  return `${body}.${sign(body)}`;
}

export function decodeSession(token: string | undefined, now = Date.now()): Session | null {
  if (!token) return null;
  const [body, mac] = token.split('.');
  if (!body || !mac) return null;
  try {
    const want = Buffer.from(sign(body));
    const got = Buffer.from(mac);
    if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
    const s = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as Session;
    if (typeof s.exp !== 'number' || s.exp * 1000 < now) return null;
    if (s.role !== 'triage' && s.role !== 'radar') return null;
    return s;
  } catch {
    return null;
  }
}

export async function currentSession(): Promise<Session | null> {
  const jar = await cookies();
  return decodeSession(jar.get(SESSION_COOKIE)?.value);
}

export const cookieOptions = () => ({
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: process.env.OBHOY_MODE !== 'offline' && process.env.NODE_ENV === 'production',
  path: '/',
  maxAge: MAX_AGE_S,
});

/** Check the password with Supabase Auth, then look the email up in the staff table. */
export async function verifyStaff(email: string, password: string): Promise<Omit<Session, 'exp'> | null> {
  const url = supabaseUrl();
  const anon = publishableKey();
  if (!url || !anon) throw new Error('Supabase Auth is not configured');
  const res = await fetch(`${url}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: anon, 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
    cache: 'no-store',
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) return null;
  const auth = (await res.json()) as { user?: { email?: string } };
  const confirmed = (auth.user?.email ?? '').toLowerCase();
  if (!confirmed || confirmed !== email.trim().toLowerCase()) return null;
  const found = await rpc<{ ok: boolean; staff?: Omit<Session, 'exp'> }>('api_staff_lookup', { email: confirmed });
  return found.ok && found.staff ? found.staff : null;
}
