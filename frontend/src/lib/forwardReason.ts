// Why a hospital forwarded a case. The desk sends a reason key (saved as
// "key:bed", with any typed note after a space), so Help and the desk each show
// it in their own language; a typed note is shown as typed. Older rows hold
// plain text and are shown as they are.

export type Lang = "en" | "bn";

export const FORWARD_REASONS = ["bed", "doctor", "equipment", "blood", "full"] as const;
export type ForwardReason = (typeof FORWARD_REASONS)[number];

const LABELS: Record<ForwardReason, { en: string; bn: string }> = {
  bed: { en: "No free bed", bn: "খালি বেড নেই" },
  doctor: { en: "Specialist not on duty", bn: "বিশেষজ্ঞ ডিউটিতে নেই" },
  equipment: { en: "Equipment not working", bn: "যন্ত্র কাজ করছে না" },
  blood: { en: "No matching blood", bn: "মেলে এমন রক্ত নেই" },
  full: { en: "Emergency room is full", bn: "জরুরি বিভাগ ভর্তি" },
};

export function forwardReasonLabel(lang: Lang, key: ForwardReason): string {
  return LABELS[key][lang];
}

/** What the desk sends: "key:bed", "key:bed Only the ICU is left", or a typed note alone. */
export function encodeForwardReason(key: ForwardReason | null, note: string): string {
  const text = note.trim();
  if (!key) return text;
  return text ? `key:${key} ${text}` : `key:${key}`;
}

const KEYED = /^key:([a-z]+)(?:\s+([\s\S]*))?$/;

/** Split a saved reason into its key (if any) and the typed note. */
export function decodeForwardReason(saved: string | null | undefined): { key: ForwardReason | null; note: string } {
  const raw = (saved ?? "").trim();
  const m = KEYED.exec(raw);
  if (m && (FORWARD_REASONS as readonly string[]).includes(m[1]!)) return { key: m[1] as ForwardReason, note: (m[2] ?? "").trim() };
  return { key: null, note: raw };
}

/** The reason in the reader's language: "No free bed", "No free bed, Only the ICU is left", or old plain text as saved. */
export function forwardReasonText(lang: Lang, saved: string | null | undefined): string {
  const { key, note } = decodeForwardReason(saved);
  if (!key) return note;
  const label = forwardReasonLabel(lang, key);
  return note ? `${label}, ${note}` : label;
}
