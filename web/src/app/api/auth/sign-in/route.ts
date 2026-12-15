// Staff sign-in for Obhoy Triage and Obhoy Radar.
import { cookies } from 'next/headers';
import { SESSION_COOKIE, cookieOptions, encodeSession, verifyStaff } from '@/lib/session';
import { failure, json, sameOrigin } from '@/lib/server';

export async function POST(req: Request) {
  if (!sameOrigin(req)) return json({ ok: false }, 403);
  try {
    const b = (await req.json().catch(() => ({}))) as { email?: unknown; password?: unknown; app?: unknown };
    const email = typeof b.email === 'string' ? b.email.trim().toLowerCase().slice(0, 200) : '';
    const password = typeof b.password === 'string' ? b.password.slice(0, 200) : '';
    const app = b.app === 'radar' ? 'radar' : 'triage';
    if (!email || !password) return json({ ok: false, error: 'invalid' }, 400);
    const staff = await verifyStaff(email, password);
    if (!staff) return json({ ok: false, error: 'invalid' }, 401);
    if (staff.role !== app) return json({ ok: false, error: 'wrong_app' }, 403);
    const jar = await cookies();
    jar.set(SESSION_COOKIE, encodeSession(staff), cookieOptions());
    return json({ ok: true, role: staff.role });
  } catch (err) {
    return failure(err);
  }
}
