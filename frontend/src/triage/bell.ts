// The bell's panel: the latest events on this desk, newest first, built from
// the rows the desk already has (no extra server call). Kept free of imports
// so the frontend tests can load it directly.

export type BellKind = "new" | "blood" | "arrived" | "donorAsk" | "donors";

export interface BellEvent {
  /** Stable per event, so React keys and "seen" checks hold across refetches. */
  key: string;
  kind: BellKind;
  at: string;
  requestId: string;
  caseId: string;
  level: string;
  /** The blood group: the family's answer ("blood"), or the group asked for ("donorAsk"). */
  group: string | null;
  /** The family's answer to a donor ask ("donors"). */
  answer?: "coming" | "none";
}

/** Just the fields this file reads from a desk row. */
export interface BellRow {
  id: string;
  sentAt: string;
  status?: string;
  bloodRequests?: { at: string; group: string | null; reply?: { answer: "coming" | "none"; at: string } | null }[];
  case: {
    id: string;
    level: string;
    arrivedAt: string | null;
    acceptedHere: boolean;
    bloodGroupAsk?: { here: boolean; answered: boolean; answer: string | null; answeredAt: string | null } | null;
  };
}

export const BELL_MAX = 20;

/** New case, blood group answered, family arrived: newest first, at most `max`. */
export function bellEvents(rows: BellRow[], max = BELL_MAX): BellEvent[] {
  const out: BellEvent[] = [];
  const seen = new Set<string>();
  const add = (e: BellEvent) => {
    if (seen.has(e.key) || Number.isNaN(Date.parse(e.at))) return;
    seen.add(e.key);
    out.push(e);
  };
  for (const r of rows) {
    const base = { requestId: r.id, caseId: r.case.id, level: r.case.level, group: null };
    add({ ...base, key: `new:${r.id}`, kind: "new", at: r.sentAt });
    const ask = r.case.bloodGroupAsk;
    if (ask && ask.here && ask.answered && ask.answeredAt) {
      add({ ...base, key: `blood:${r.case.id}`, kind: "blood", at: ask.answeredAt, group: ask.answer });
    }
    // Donor asks this desk sent (a note for the blood bank), and each family's answer.
    if (r.status === undefined || r.status === "accepted") {
      for (const b of r.bloodRequests ?? []) {
        add({ ...base, key: `donorAsk:${r.id}:${b.at}`, kind: "donorAsk", at: b.at, group: b.group });
        if (b.reply) add({ ...base, key: `donors:${r.id}:${b.at}`, kind: "donors", at: b.reply.at, answer: b.reply.answer });
      }
    }
    if (r.case.acceptedHere && r.case.arrivedAt) {
      add({ ...base, key: `arrived:${r.case.id}`, kind: "arrived", at: r.case.arrivedAt });
    }
  }
  out.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  return out.slice(0, max);
}

/** Events newer than the last time the panel was opened. */
export function unreadSince(events: BellEvent[], seenAt: number): number {
  return events.filter((e) => Date.parse(e.at) > seenAt).length;
}
