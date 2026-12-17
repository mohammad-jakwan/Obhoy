"use client";
// One request on the desk: the row in the list, and the full case with its
// actions (accept, forward, bed hold, patient arrived, ask for blood).
import { useState } from "react";
import { PhoneIcon } from "@/help/icons";
import { DANGER, EQUIP, SPEC, TYPE_NAME, UNIT, missingBloodLabel, pick, type Lang } from "@/help/texts";
import { BLOOD_GROUPS, type DeskRequest, type Level } from "./api";
import { clock, groupPhone, num, timeOfDay, tt, type TriageKey } from "./texts";

const LEVEL_PILL: Record<Level, string> = {
  red: "bg-danger text-white",
  amber: "bg-amber-soft text-amber border border-amber/30",
  // Green is allowed on Triage, for "no danger sign" only.
  green: "bg-ok-soft text-ok border border-ok/30",
};
const LEVEL_EDGE: Record<Level, string> = { red: "border-l-danger", amber: "border-l-amber", green: "border-l-ok" };

export function LevelPill({ lang, level }: { lang: Lang; level: Level }) {
  return <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${LEVEL_PILL[level]}`}>{tt(lang, `level.${level}`)}</span>;
}

/** "AI said: urgent" — the AI's own reading, kept small: the level is what staff act on. */
export function AiNote({ lang, r }: { lang: Lang; r: DeskRequest }) {
  if (!r.case.ai) return null;
  const u = r.case.aiUrgency;
  return <span className="text-xs text-ink-2">{u ? tt(lang, "ai.said", { u: tt(lang, `ai.${u}`) }) : tt(lang, "ai.unsure")}</span>;
}

/** True while this hospital still has to answer. */
export const isWaiting = (r: DeskRequest, now: number) => r.status === "waiting" && r.case.status === "asking" && new Date(r.deadline).getTime() > now;
/** True while the patient is on the way here (or the hold just ended). */
export const isComing = (r: DeskRequest) => r.status === "accepted" && (r.case.status === "accepted" || r.case.status === "hold_expired");

function ago(lang: Lang, iso: string, now: number) {
  const min = Math.max(0, Math.round((now - Date.parse(iso)) / 60_000));
  if (!Number.isFinite(min)) return "";
  return min < 1 ? tt(lang, "list.now") : tt(lang, "list.ago", { n: min });
}

/** The countdown turns red for its last 30 seconds. */
const LAST_SECONDS = 30;

/**
 * "2:41 left to answer", live, on a waiting card (small) and in the case (big).
 * Red in the last 30 seconds, before the request moves on to the next hospitals.
 */
export function AnswerCountdown({ lang, deadline, now, big = false }: { lang: Lang; deadline: string; now: number; big?: boolean }) {
  const ms = Date.parse(deadline) - now;
  const last = ms <= LAST_SECONDS * 1000;
  const MARK = "\u0000";
  const [before, after] = tt(lang, "answer.left", { time: MARK }).split(MARK);
  const colour = last ? "text-danger" : "text-wine";
  return (
    <span role="timer" className={`flex flex-wrap items-baseline gap-x-1.5 font-semibold ${big ? "text-base" : "text-sm"} ${colour}`}>
      {before?.trim() ? <span>{before.trim()}</span> : null}
      <span className={`tabular-nums ${big ? "text-3xl font-bold" : ""}`}>{clock(lang, ms)}</span>
      {after?.trim() ? <span>{after.trim()}</span> : null}
    </span>
  );
}

export function CaseRow({ lang, r, now, selected, onOpen }: { lang: Lang; r: DeskRequest; now: number; selected: boolean; onOpen: () => void }) {
  const waiting = isWaiting(r, now);
  const area = r.case.area ? (lang === "bn" ? r.case.area.nameBn : r.case.area.nameEn) : null;
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-current={selected}
      className={`tile flex w-full flex-col gap-1 border-l-[6px] p-3 text-left ${LEVEL_EDGE[r.case.level]} ${selected ? "tile-selected" : ""}`}
    >
      <span className="flex items-center gap-2">
        <LevelPill lang={lang} level={r.case.level} />
        {waiting && !r.readAt ? <span className="rounded-full bg-wine px-2 py-0.5 text-xs font-bold text-white">{tt(lang, "list.new")}</span> : null}
        <span className="ml-auto text-xs text-ink-2">{ago(lang, r.sentAt, now)}</span>
      </span>
      <span className="text-lg font-bold leading-tight">{pick(lang, TYPE_NAME[r.case.type])}</span>
      <span className="flex flex-wrap items-center gap-x-2 text-sm text-ink-2">
        {area ? <span>{area}</span> : null}
        {r.tMin != null ? <span>· {tt(lang, "common.min", { n: Math.round(r.tMin) })}</span> : null}
        {r.case.bloodGroup ? <span>· {r.case.bloodGroup === "unknown" ? "?" : r.case.bloodGroup}</span> : null}
      </span>
      <AiNote lang={lang} r={r} />
      {waiting ? (
        <AnswerCountdown lang={lang} deadline={r.deadline} now={now} />
      ) : isComing(r) && r.case.holdUntil && r.case.status === "accepted" ? (
        <span className="text-sm font-semibold text-wine tabular-nums">
          {tt(lang, "hold.left")} {clock(lang, new Date(r.case.holdUntil).getTime() - now)}
        </span>
      ) : null}
    </button>
  );
}

function missingText(lang: Lang, m: { kind: string; item: string }): string {
  const name = (map: Record<string, { en: string; bn: string }>) => pick(lang, map[m.item] ?? { en: m.item, bn: m.item });
  if (m.kind === "specialist") return lang === "bn" ? `${name(SPEC)} ডিউটিতে` : `${name(SPEC)} on duty`;
  if (m.kind === "equipment") return lang === "bn" ? `চালু ${name(EQUIP)}` : `working ${name(EQUIP)}`;
  if (m.kind === "bed") return lang === "bn" ? "খালি বেড" : "a free bed";
  if (m.kind === "blood_bank") return lang === "bn" ? "ব্লাড ব্যাংক" : "a blood bank";
  if (m.kind === "blood") return lang === "bn" ? `${missingBloodLabel(m.item)} রক্ত` : `${missingBloodLabel(m.item)} blood`;
  return lang === "bn" ? "অ্যান্টিভেনম" : "antivenom";
}

const STOCK: Record<string, { en: string; bn: string }> = {
  Available: { en: "Available", bn: "আছে" },
  Limited: { en: "Limited", bn: "অল্প আছে" },
  None: { en: "None", bn: "নেই" },
};

const REASONS: TriageKey[] = ["forward.r.bed", "forward.r.doctor", "forward.r.equipment", "forward.r.blood", "forward.r.full"];

export interface Actions {
  accept: (doctorName: string) => Promise<void>;
  forward: (reason: string) => Promise<void>;
  arrived: () => Promise<void>;
  askBlood: (bags: number, group?: string) => Promise<void>;
}

export function CaseDetail({ lang, r, now, actions }: { lang: Lang; r: DeskRequest; now: number; actions: Actions }) {
  const c = r.case;
  const waiting = isWaiting(r, now);
  const coming = isComing(r);
  const area = c.area ? (lang === "bn" ? c.area.nameBn : c.area.nameEn) : null;
  const dangerEntries = Object.entries(c.danger);
  const why = c.ai?.why ? pick(lang, c.ai.why) : null;
  // The case's accepted unit is this hospital's only if this hospital took the patient.
  const unitKey = (c.acceptedHere ? c.acceptedUnit : null) ?? r.unit;
  const unit = unitKey ? UNIT[unitKey] : undefined;

  return (
    <article className="flex flex-col gap-3" aria-live="polite">
      <section className={`glass flex flex-col gap-2 p-4 ${c.level === "red" ? "border-2 border-danger" : ""}`}>
        <div className="flex flex-wrap items-center gap-2">
          <LevelPill lang={lang} level={c.level} />
          <span className="text-xs text-ink-2">{tt(lang, "case.round", { round: r.round, rank: r.rank })}</span>
        </div>
        <h2 className="text-[26px] font-bold leading-tight">{pick(lang, TYPE_NAME[c.type])}</h2>
        {c.level === "red" ? <p className="rounded-2xl bg-danger-soft px-3 py-2 text-sm font-semibold text-danger">{tt(lang, "level.redNote")}</p> : null}
        {c.ai ? (
          <div className="flex flex-col gap-0.5 rounded-2xl border border-line bg-white/60 px-3 py-2">
            <AiNote lang={lang} r={r} />
            {why ? <span className="text-xs text-ink-2">{why}</span> : null}
            {c.ai.raisedBySafetyNet ? <span className="text-xs font-semibold text-danger">{tt(lang, "ai.net")}</span> : null}
            <span className="text-[11px] text-hint">{tt(lang, "ai.note")}</span>
          </div>
        ) : null}
        {waiting ? <AnswerCountdown lang={lang} deadline={r.deadline} now={now} big /> : null}
      </section>

      {waiting ? <Answer lang={lang} actions={actions} /> : null}
      {coming || (r.status === "accepted" && c.status === "arrived") ? <Hold lang={lang} r={r} now={now} actions={actions} /> : null}
      {!waiting && !coming && r.status !== "accepted" ? (
        <p className="tile px-3 py-2 text-sm text-ink-2">
          {r.status === "redirected"
            ? tt(lang, "state.redirected", { reason: r.redirectReason ?? "" })
            : r.status === "withdrawn"
              ? tt(lang, "state.withdrawn")
              : r.status === "timed_out" || (r.status === "waiting" && c.status === "asking")
                ? tt(lang, "state.timed_out")
                : tt(lang, "state.closed")}
        </p>
      ) : null}

      <section className="glass grid gap-3 p-4 sm:grid-cols-2">
        {c.freeText ? (
          <div className="sm:col-span-2">
            <h3 className="text-sm font-semibold text-ink-2">{tt(lang, "case.words")}</h3>
            <p lang={c.lang} className="text-[17px]">“{c.freeText}”</p>
          </div>
        ) : null}

        {dangerEntries.length ? (
          <div className="sm:col-span-2">
            <h3 className="text-sm font-semibold text-ink-2">{tt(lang, "case.danger")}</h3>
            <ul className="mt-1 flex flex-col gap-1">
              {dangerEntries.map(([id, yes]) => (
                <li key={id} className="flex items-start gap-2 text-[15px]">
                  <span className={`mt-0.5 w-12 shrink-0 rounded-full text-center text-xs font-bold ${yes ? "bg-danger text-white" : "bg-line text-ink-2"}`}>
                    {tt(lang, yes ? "case.yes" : "case.no")}
                  </span>
                  <span className={yes ? "font-semibold" : "text-ink-2"}>{DANGER[id] ? pick(lang, DANGER[id]) : id}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {c.bloodGroup ? (
          <div>
            <h3 className="text-sm font-semibold text-ink-2">{tt(lang, "case.blood")}</h3>
            <p className="text-2xl font-bold">{c.bloodGroup === "unknown" ? "?" : c.bloodGroup}</p>
            {c.bloodGroup === "unknown" ? <p className="text-xs text-ink-2">{tt(lang, "case.bloodUnknown")}</p> : null}
            {c.compatibleBags != null && c.compatibleLabel ? (
              <p className={`text-sm font-semibold ${c.compatibleLabel === "Available" ? "text-ok" : "text-amber"}`}>
                {tt(lang, "case.bags", { n: c.compatibleBags, label: pick(lang, STOCK[c.compatibleLabel]!) })}
              </p>
            ) : null}
          </div>
        ) : null}

        <div>
          <h3 className="text-sm font-semibold text-ink-2">{tt(lang, "case.phone")}</h3>
          {c.phone ? (
            <a href={`tel:${c.phone}`} className="mt-1 inline-flex h-11 items-center gap-1.5 rounded-full border border-wine px-3 font-semibold text-wine">
              <PhoneIcon size={18} /> {num(lang, groupPhone(c.phone))}
            </a>
          ) : (
            <p className="text-sm text-ink-2">{tt(lang, "case.phoneHidden")}</p>
          )}
        </div>

        <div>
          <h3 className="text-sm font-semibold text-ink-2">{tt(lang, "case.from")}</h3>
          <p className="text-[15px]">{area ?? "—"}</p>
          {r.tMin != null && r.km != null ? (
            <p className="text-sm text-ink-2">
              {tt(lang, "case.travel", { time: tt(lang, "common.min", { n: Math.round(r.tMin) }), km: tt(lang, "common.km", { n: Math.round(r.km * 10) / 10 }) })}
            </p>
          ) : null}
        </div>

        {unit ? (
          <div>
            <h3 className="text-sm font-semibold text-ink-2">{tt(lang, "case.unit")}</h3>
            <p className="text-[15px]">{pick(lang, unit)}</p>
          </div>
        ) : null}

        {r.missing.length ? (
          <div className="sm:col-span-2 rounded-2xl border border-amber/30 bg-amber-soft px-3 py-2 text-sm text-amber">
            <p className="font-semibold">{tt(lang, "case.lacks", { items: r.missing.map((m) => missingText(lang, m)).join(", ") })}</p>
            <p>{tt(lang, "case.lacksNote")}</p>
          </div>
        ) : null}
      </section>
    </article>
  );
}

/** Accept (with the doctor's name) or forward (with a reason). */
function Answer({ lang, actions }: { lang: Lang; actions: Actions }) {
  const [doctor, setDoctor] = useState(() => (typeof window === "undefined" ? "" : (localStorage.getItem("obhoy.triage.doctor") ?? "")));
  const [reason, setReason] = useState("");
  const [forwarding, setForwarding] = useState(false);
  const [busy, setBusy] = useState(false);

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="glass flex flex-col gap-3 p-4">
      {!forwarding ? (
        <>
          <h3 className="text-lg font-bold">{tt(lang, "accept.title")}</h3>
          <label className="flex flex-col gap-1 text-sm font-semibold">
            {tt(lang, "accept.doctor")}
            <input
              value={doctor}
              onChange={(e) => setDoctor(e.target.value)}
              maxLength={80}
              placeholder="Dr. …"
              className="h-12 rounded-2xl border border-line bg-white/80 px-3 text-base font-normal outline-none focus:border-wine"
            />
            <span className="text-xs font-normal text-ink-2">{tt(lang, "accept.doctorHint")}</span>
          </label>
          <p className="text-xs text-ink-2">{tt(lang, "accept.note")}</p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy || doctor.trim().length < 2}
              aria-busy={busy}
              onClick={() =>
                run(async () => {
                  localStorage.setItem("obhoy.triage.doctor", doctor.trim());
                  await actions.accept(doctor.trim());
                })
              }
              className="h-12 flex-1 rounded-full bg-wine px-5 text-lg font-semibold text-white shadow-[0_4px_14px_rgb(140_28_46/0.3)] disabled:opacity-50"
            >
              {tt(lang, "accept.go")}
            </button>
            <button type="button" onClick={() => setForwarding(true)} className="h-12 rounded-full border border-line bg-white px-4 font-semibold">
              {tt(lang, "forward.title")}
            </button>
          </div>
        </>
      ) : (
        <>
          <h3 className="text-lg font-bold">{tt(lang, "forward.title")}</h3>
          <div className="flex flex-wrap gap-2" role="group" aria-label={tt(lang, "forward.reason")}>
            {REASONS.map((k) => {
              const text = tt(lang, k);
              return (
                <button
                  key={k}
                  type="button"
                  aria-pressed={reason === text}
                  onClick={() => setReason(text)}
                  className={`min-h-11 rounded-full px-3 text-sm font-semibold ${reason === text ? "tile-selected text-wine" : "tile"}`}
                >
                  {text}
                </button>
              );
            })}
          </div>
          <label className="flex flex-col gap-1 text-sm font-semibold">
            {tt(lang, "forward.reason")}
            <input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={200}
              className="h-12 rounded-2xl border border-line bg-white/80 px-3 text-base font-normal outline-none focus:border-wine"
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy || reason.trim().length < 2}
              aria-busy={busy}
              onClick={() => run(() => actions.forward(reason.trim()))}
              className="h-12 flex-1 rounded-full bg-wine px-5 font-semibold text-white disabled:opacity-50"
            >
              {tt(lang, "forward.go")}
            </button>
            <button type="button" onClick={() => setForwarding(false)} className="h-12 rounded-full border border-line bg-white px-4 font-semibold">
              {tt(lang, "common.cancel")}
            </button>
          </div>
        </>
      )}
    </section>
  );
}

/** The 30-minute bed hold, "Patient arrived", and asking the family for blood. */
function Hold({ lang, r, now, actions }: { lang: Lang; r: DeskRequest; now: number; actions: Actions }) {
  const c = r.case;
  const [busy, setBusy] = useState(false);
  const knownGroup = c.bloodGroup && c.bloodGroup !== "unknown" ? c.bloodGroup : "";
  const [group, setGroup] = useState(knownGroup);
  const [bags, setBags] = useState(1);
  const holdEnd = c.holdUntil ? new Date(c.holdUntil).getTime() : null;
  const acceptedAt = c.acceptedAt ? new Date(c.acceptedAt).getTime() : null;
  const share = holdEnd && acceptedAt ? Math.max(0, Math.min(1, (holdEnd - now) / (holdEnd - acceptedAt))) : 0;

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="glass flex flex-col gap-3 border-2 border-wine p-4">
      {c.status === "accepted" ? (
        <>
          <p className="text-xl font-bold text-wine">{tt(lang, "hold.title")}</p>
          {c.doctorName ? <p className="text-sm text-ink-2">{tt(lang, "hold.by", { doctor: c.doctorName })}</p> : null}
          {holdEnd ? (
            <>
              <p className="flex items-baseline gap-2">
                <span className="text-sm text-ink-2">{tt(lang, "hold.left")}</span>
                <span className="text-3xl font-bold tabular-nums text-wine">{clock(lang, holdEnd - now)}</span>
              </p>
              <div className="h-2 overflow-hidden rounded-full bg-line" aria-hidden>
                <div className={`h-full rounded-full ${share < 0.2 ? "bg-amber" : "bg-wine"}`} style={{ width: `${share * 100}%` }} />
              </div>
            </>
          ) : null}
        </>
      ) : c.status === "hold_expired" ? (
        <p className="rounded-2xl border border-amber/30 bg-amber-soft px-3 py-2 text-sm text-amber">{tt(lang, "hold.ended")}</p>
      ) : c.arrivedAt ? (
        <p className="text-xl font-bold text-ok">{tt(lang, "arrived.done", { time: timeOfDay(lang, c.arrivedAt) })}</p>
      ) : null}

      {c.status === "accepted" || c.status === "hold_expired" ? (
        <button
          type="button"
          disabled={busy}
          aria-busy={busy}
          onClick={() => run(actions.arrived)}
          className="h-12 rounded-full bg-wine text-lg font-semibold text-white shadow-[0_4px_14px_rgb(140_28_46/0.3)] disabled:opacity-50"
        >
          {tt(lang, "arrived.go")}
        </button>
      ) : null}

      <div className="flex flex-col gap-2 rounded-2xl border border-line bg-white/60 p-3">
        <h3 className="font-bold">{tt(lang, "blood.title")}</h3>
        <p className="text-xs text-ink-2">{tt(lang, "blood.note")}</p>
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-sm font-semibold">
            {tt(lang, "blood.group")}
            <select
              value={group}
              onChange={(e) => setGroup(e.target.value)}
              className="h-11 rounded-2xl border border-line bg-white px-3 text-base font-normal"
            >
              <option value="" disabled>
                {tt(lang, "blood.pickGroup")}
              </option>
              {BLOOD_GROUPS.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          </label>
          <div className="flex flex-col gap-1 text-sm font-semibold">
            {tt(lang, "blood.bags")}
            <div className="flex items-center gap-1">
              <button type="button" aria-label="−" onClick={() => setBags((b) => Math.max(1, b - 1))} className="h-11 w-11 rounded-full border border-line bg-white text-xl">
                −
              </button>
              <span className="w-8 text-center text-lg tabular-nums">{num(lang, bags)}</span>
              <button type="button" aria-label="+" onClick={() => setBags((b) => Math.min(10, b + 1))} className="h-11 w-11 rounded-full border border-line bg-white text-xl">
                +
              </button>
            </div>
          </div>
          <button
            type="button"
            disabled={busy || !group}
            aria-busy={busy}
            onClick={() => run(() => actions.askBlood(bags, group || undefined))}
            className="h-11 flex-1 rounded-full border-2 border-wine px-4 font-semibold text-wine disabled:opacity-50"
          >
            {group ? tt(lang, "blood.go", { n: bags, group }) : tt(lang, "blood.pickGroup")}
          </button>
        </div>
        {r.bloodRequests.map((b) => (
          <p key={b.at} className="text-sm text-ink-2">
            {tt(lang, "blood.asked", { n: b.bags, group: b.group ?? "", time: timeOfDay(lang, b.at) })}
          </p>
        ))}
      </div>
    </section>
  );
}
