// Numbers, money, times and durations in Bangla or English. Bangla uses
// Bangla digits. Times are always Dhaka time, on the server and the phone.
type L = 'bn' | 'en';
const loc = (lang: L) => (lang === 'bn' ? 'bn-BD' : 'en-GB');

export function num(lang: L, n: number, digits = 0): string {
  return new Intl.NumberFormat(loc(lang), { maximumFractionDigits: digits, minimumFractionDigits: 0 }).format(n);
}

export function money(lang: L, bdt: number): string {
  return `৳${num(lang, bdt)}`;
}

export function pct(lang: L, p: number): string {
  return `${num(lang, Math.round(p * 100))}%`;
}

/** Minutes as "7 min", or "1 h 5 min" for long trips. */
export function minutes(lang: L, m: number, dict?: Record<string, string>): string {
  const total = Math.max(0, Math.round(m));
  const unit = dict?.['common.min'] ?? (lang === 'bn' ? '{n} মিনিট' : '{n} min');
  if (total < 60) return unit.replace('{n}', num(lang, Math.max(1, total)));
  const h = Math.floor(total / 60);
  const rest = total % 60;
  const hours = lang === 'bn' ? `${num(lang, h)} ঘণ্টা` : `${h} h`;
  return rest ? `${hours} ${unit.replace('{n}', num(lang, rest))}` : hours;
}

export function km(lang: L, k: number): string {
  return lang === 'bn' ? `${num(lang, k, 1)} কিমি` : `${num(lang, k, 1)} km`;
}

/** mm:ss countdown, e.g. 2:59 or ০:১৮. */
export function countdown(lang: L, seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  const mm = Math.floor(s / 60);
  const ss = s % 60;
  return `${num(lang, mm)}:${num(lang, Math.floor(ss / 10))}${num(lang, ss % 10)}`;
}

export function clock(lang: L, iso: string): string {
  return new Intl.DateTimeFormat(loc(lang), { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Dhaka' }).format(new Date(iso));
}

export function dayMonth(lang: L, iso: string): string {
  return new Intl.DateTimeFormat(loc(lang), { day: 'numeric', month: 'short', timeZone: 'Asia/Dhaka' }).format(new Date(iso));
}

export function weekday(lang: L, isoDate: string): string {
  return new Intl.DateTimeFormat(loc(lang), { weekday: 'short', day: 'numeric', timeZone: 'Asia/Dhaka' }).format(new Date(`${isoDate}T12:00:00+06:00`));
}

/** Show a phone number in readable groups: 01712-345678. */
export function phoneGroups(p: string): string {
  return p.length === 11 ? `${p.slice(0, 5)}-${p.slice(5)}` : p;
}
