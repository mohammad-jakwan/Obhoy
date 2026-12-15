// Family call-back numbers: real Bangladeshi mobile numbers only,
// 01[3-9] followed by 8 digits. Bangla digits, spaces, dashes and +880 are accepted.
const BN_DIGITS = '০১২৩৪৫৬৭৮৯';

export function normalisePhone(input: string): string {
  let s = [...String(input ?? '')]
    .map((ch) => {
      const i = BN_DIGITS.indexOf(ch);
      return i >= 0 ? String(i) : ch;
    })
    .join('')
    .replace(/[\s\-().]/g, '');
  if (s.startsWith('+880')) s = '0' + s.slice(4);
  else if (s.startsWith('880') && s.length === 13) s = '0' + s.slice(3);
  return s;
}

export function isFamilyPhone(input: string): boolean {
  return /^01[3-9]\d{8}$/.test(normalisePhone(input));
}
