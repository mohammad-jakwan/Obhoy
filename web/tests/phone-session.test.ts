import { beforeAll, describe, expect, it } from 'vitest';
import { isFamilyPhone, normalisePhone } from '../src/lib/phone';
import { decodeSession, encodeSession } from '../src/lib/session';
import { countdown, minutes, money, num } from '../src/lib/format';

describe('family phone numbers', () => {
  it('accepts real mobile numbers only', () => {
    for (const ok of ['01712345678', '01312345678', '01912345678', '+8801712345678', '01712-345678', '০১৭১২৩৪৫৬৭৮']) expect(isFamilyPhone(ok)).toBe(true);
    for (const bad of ['01212345678', '01012345678', '01000000101', '0171234567', '017123456789', '']) expect(isFamilyPhone(bad)).toBe(false);
  });
  it('normalises Bangla digits and +880', () => {
    expect(normalisePhone('+880 1712 345678')).toBe('01712345678');
    expect(normalisePhone('০১৭১২-৩৪৫৬৭৮')).toBe('01712345678');
  });
});

describe('sign-in cookie', () => {
  beforeAll(() => {
    process.env.OBHOY_SESSION_SECRET = 'x'.repeat(40);
  });
  const s = { email: 'nilachal@obhoy.test', role: 'triage' as const, hospital_id: 'nilachal', display_name: 'desk' };
  it('round-trips', () => {
    expect(decodeSession(encodeSession(s))).toMatchObject(s);
  });
  it('rejects tampering', () => {
    const tok = encodeSession(s);
    const [body, mac] = tok.split('.');
    const forged = Buffer.from(JSON.stringify({ ...s, hospital_id: 'buriganga', exp: 9e9 })).toString('base64url');
    expect(decodeSession(`${forged}.${mac}`)).toBeNull();
    expect(decodeSession(`${body}.x${mac}`)).toBeNull();
    expect(decodeSession('nonsense')).toBeNull();
  });
  it('expires after 12 hours', () => {
    const tok = encodeSession(s, Date.now() - 13 * 3600 * 1000);
    expect(decodeSession(tok)).toBeNull();
  });
});

describe('Bangla and English formatting', () => {
  it('uses Bangla digits in Bangla', () => {
    expect(num('bn', 123)).toBe('১২৩');
    expect(money('bn', 10000)).toBe('৳১০,০০০');
    expect(money('en', 10000)).toBe('৳10,000');
    expect(countdown('bn', 18)).toBe('০:১৮');
    expect(countdown('en', 179.2)).toBe('3:00');
  });
  it('writes minutes and hours', () => {
    expect(minutes('en', 7)).toBe('7 min');
    expect(minutes('en', 75)).toBe('1 h 15 min');
    expect(minutes('bn', 5)).toBe('৫ মিনিট');
  });
});
