// Checks for the code review of 15 Dec 2026 (the database ones are in supabase/tests/obhoy_checks.sql).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { senderKey } from '../src/lib/create-emergency';
import { DbError } from '../src/lib/db';
import { failure } from '../src/lib/server';

afterEach(() => vi.restoreAllMocks());

describe('sender key for the report limit', () => {
  it('is a one-way hash of the first forwarded address, never the address', () => {
    const k = senderKey(new Headers({ 'x-forwarded-for': '203.0.113.7, 10.0.0.1' }));
    expect(k).toMatch(/^[0-9a-f]{64}$/);
    expect(k).not.toContain('203.0.113.7');
    expect(senderKey(new Headers({ 'x-forwarded-for': '203.0.113.7' }))).toBe(k);
    expect(senderKey(new Headers({ 'x-forwarded-for': '203.0.113.8' }))).not.toBe(k);
  });

  it('gives no key in offline mode, where every request comes from this computer', () => {
    const saved = process.env.OBHOY_MODE;
    process.env.OBHOY_MODE = 'offline';
    try {
      expect(senderKey(new Headers({ 'x-forwarded-for': '127.0.0.1' }))).toBeNull();
    } finally {
      if (saved === undefined) delete process.env.OBHOY_MODE;
      else process.env.OBHOY_MODE = saved;
    }
  });

  it('falls back to x-real-ip, and gives no key without an address', () => {
    expect(senderKey(new Headers({ 'x-real-ip': '198.51.100.2' }))).toMatch(/^[0-9a-f]{64}$/);
    expect(senderKey(new Headers())).toBeNull();
  });
});

describe('errors sent to the browser', () => {
  it('hides raw database errors', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = failure(new DbError('new row for relation "hospital_units" violates check constraint "hospital_units_check"', 400));
    const body = (await res.json()) as Record<string, unknown>;
    expect(res.status).toBe(400);
    expect(JSON.stringify(body)).not.toContain('hospital_units');
  });

  it('keeps the app own bad_input messages', async () => {
    const res = failure(new DbError('bad_input: location must be in Bangladesh', 400));
    expect(((await res.json()) as { message?: string }).message).toBe('bad_input: location must be in Bangladesh');
  });
});
