// The desk's order: Critical, then Serious, then Stable; within a level the
// least time left first. No imports, so `npm test` runs it with plain Node.

export type SortLevel = "red" | "amber" | "green";
export const LEVEL_RANK: Record<SortLevel, number> = { red: 0, amber: 1, green: 2 };

/** Time left as a number to sort by; a missing or bad time goes last. */
const endOf = (iso: string | null | undefined) => {
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(t) ? t : Number.POSITIVE_INFINITY;
};

/** A new array: most urgent level first, then the soonest end (answer deadline or bed hold). */
export function urgentFirst<T>(rows: readonly T[], level: (r: T) => SortLevel, end: (r: T) => string | null | undefined): T[] {
  return [...rows].sort((a, b) => LEVEL_RANK[level(a)] - LEVEL_RANK[level(b)] || endOf(end(a)) - endOf(end(b)));
}
