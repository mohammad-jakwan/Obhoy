// "Plan a fix", worked out in the browser only: nothing is saved or sent.
//
// Adding ICU beds to a district lowers its shortfall bed for bed. Of the
// emergencies it couldn't place in the last 7 days, the ones that can need an
// ICU bed fall in the same proportion as the shortfall; the others stay.
import type { District } from "./api";

export interface PlanResult {
  shortAfter: number;
  /** Null when the district's count is under 5 (never shown on its own). */
  unplacedAfter: number | null;
}

export function planDistrict(d: Pick<District, "short" | "unplaced7" | "unplacedIcu7">, added: number): PlanResult {
  const shortAfter = Math.max(0, d.short - Math.max(0, added));
  const closed = d.short > 0 ? (d.short - shortAfter) / d.short : 0;
  const unplacedAfter = d.unplaced7 == null ? null : d.unplaced7 - Math.round((d.unplacedIcu7 ?? 0) * closed);
  return { shortAfter, unplacedAfter };
}

/** The national shortfall after a whole plan (beds added per district). */
export function planNational(national: number, districts: District[], added: Record<string, number>): number {
  return districts.reduce((n, d) => n - (d.short - planDistrict(d, added[d.id] ?? 0).shortAfter), national);
}
