"use client";
// Small pieces shared by the desk's pages: the urgency label, the time bar and
// the countdown colours. Red, amber and green appear only here.
import type { Lang } from "@/help/texts";
import type { Level } from "./api";
import { tt } from "./texts";

/** The desk's urgency, from the case's level (what the family and desk act on). */
const URGENCY: Record<Level, { key: "urg.red" | "urg.amber" | "urg.green"; cls: string }> = {
  red: { key: "urg.red", cls: "bg-t-red-soft text-t-red" },
  amber: { key: "urg.amber", cls: "bg-t-amber-soft text-t-amber" },
  green: { key: "urg.green", cls: "bg-t-green-soft text-t-green" },
};
export const LEVEL_RANK: Record<Level, number> = { red: 0, amber: 1, green: 2 };

export function UrgencyPill({ lang, level }: { lang: Lang; level: Level }) {
  const u = URGENCY[level];
  // Uppercase in English only: Bangla has no capitals.
  return (
    <span className={`inline-flex h-6 shrink-0 items-center rounded-[4px] px-2.5 text-xs font-semibold tracking-wide ${lang === "en" ? "uppercase" : ""} ${u.cls}`}>
      {tt(lang, u.key)}
    </span>
  );
}

/** The small "Check" tag: the AI was unsure, chose "other", or clashed with a danger word. */
export function CheckTag({ lang, title }: { lang: Lang; title?: string }) {
  return (
    <span
      title={title}
      className="inline-flex h-6 shrink-0 items-center gap-1 rounded-[4px] border border-t-amber/50 bg-white px-2 text-xs font-semibold text-t-amber"
    >
      <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-t-amber" />
      {tt(lang, "check.tag")}
    </span>
  );
}

/** "Family asked for hospital": Help called the case calm, the family chose a hospital anyway. */
export function AskedTag({ lang }: { lang: Lang }) {
  return (
    <span title={tt(lang, "asked.title")} className="inline-flex h-6 shrink-0 items-center rounded-[4px] border border-t-line bg-white px-2 text-xs font-semibold text-t-ink-2">
      {tt(lang, "asked.tag")}
    </span>
  );
}

/** Seconds left at which the time turns amber, then red. */
export const AMBER_SECONDS = 90;
export const RED_SECONDS = 30;

/** The colour for time left: wine, amber in the last 90 s, red in the last 30 s. */
export function timeTone(msLeft: number): "wine" | "amber" | "red" {
  if (msLeft <= RED_SECONDS * 1000) return "red";
  if (msLeft <= AMBER_SECONDS * 1000) return "amber";
  return "wine";
}
const BAR_FILL = { wine: "bg-t-wine", amber: "bg-t-amber", red: "bg-t-red" } as const;
/** The countdown's own text: dark while there is time, then amber and red like the bar. */
export const TIME_TEXT = { wine: "text-t-ink", amber: "text-t-amber", red: "text-t-red" } as const;

/**
 * A 5px bar that fills as the time to answer runs out, from when the request
 * was sent to its deadline. Re-drawn every second by the desk's clock.
 */
export function TimeBar({ start, end, now, label }: { start: string; end: string; now: number; label: string }) {
  const s = Date.parse(start);
  const e = Date.parse(end);
  const total = e - s;
  const used = total > 0 ? Math.min(1, Math.max(0, (now - s) / total)) : 1;
  const tone = timeTone(e - now);
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(used * 100)}
      className="h-[5px] w-full overflow-hidden bg-t-line"
    >
      <div className={`h-full transition-[width] duration-1000 ease-linear ${BAR_FILL[tone]}`} style={{ width: `${used * 100}%` }} />
    </div>
  );
}

/** A tick, for Accept. */
export function CheckIcon({ size = 18 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  );
}

/** An arrow to the right, for Forward. */
export function ForwardIcon({ size = 18 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M4 12h14M13 6l6 6-6 6" />
    </svg>
  );
}
