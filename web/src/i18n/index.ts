import { bn } from "./bn";
import { en } from "./en";

// The two languages Obhoy speaks. Bangla is the default.
export const LANGS = ["bn", "en"] as const;
export type Lang = (typeof LANGS)[number];
export const DEFAULT_LANG: Lang = "bn";

export type TextKey = keyof typeof bn;
export type Vars = Record<string, string | number>;

const lists: Record<Lang, Record<TextKey, string>> = { bn, en };

export function isLang(value: string): value is Lang {
  return (LANGS as readonly string[]).includes(value);
}

/** Writes a number the way each language does: ১২ in Bangla, 12 in English. */
export function formatNumber(lang: Lang, n: number, maxDecimals = 0): string {
  return new Intl.NumberFormat(lang === "bn" ? "bn-BD" : "en-GB", {
    maximumFractionDigits: maxDecimals,
  }).format(n);
}

/** Looks up a text and fills in {placeholders}. Numbers get the right digits. */
export function translate(lang: Lang, key: TextKey, vars?: Vars): string {
  const text = lists[lang][key];
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (whole, name: string) => {
    const value = vars[name];
    if (value === undefined) return whole;
    return typeof value === "number" ? formatNumber(lang, value) : value;
  });
}

/** Picks the singular or plural text for a count, for example "1 hospital" or "3 hospitals". */
export function translateCount(
  lang: Lang,
  baseKey: string,
  n: number,
  vars?: Vars,
): string {
  const form = new Intl.PluralRules(lang === "bn" ? "bn" : "en").select(n);
  const key = `${baseKey}.${form === "one" ? "one" : "other"}` as TextKey;
  return translate(lang, key, { n, ...vars });
}

// Bangla names for parts of the day, as people say them: ভোর, সকাল, দুপুর...
function bnDayPart(hour24: number): string {
  if (hour24 >= 4 && hour24 < 6) return "ভোর";
  if (hour24 >= 6 && hour24 < 12) return "সকাল";
  if (hour24 >= 12 && hour24 < 15) return "দুপুর";
  if (hour24 >= 15 && hour24 < 18) return "বিকাল";
  if (hour24 >= 18 && hour24 < 20) return "সন্ধ্যা";
  return "রাত";
}

/** A clock time in Bangladesh time: "রাত ৩:১২" in Bangla, "3:12 AM" in English. */
export function formatClock(lang: Lang, when: string | Date): string {
  const date = typeof when === "string" ? new Date(when) : when;
  const parts = new Intl.DateTimeFormat("en-GB", {
    hour: "numeric",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: "Asia/Dhaka",
  }).formatToParts(date);
  const hour24 = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
  const minute = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  const mm = formatNumber(lang, minute).padStart(2, lang === "bn" ? "০" : "0");
  if (lang === "bn") return `${bnDayPart(hour24)} ${formatNumber("bn", hour12)}:${mm}`;
  return `${hour12}:${mm} ${hour24 < 12 ? "AM" : "PM"}`;
}

export const textLists = lists;
