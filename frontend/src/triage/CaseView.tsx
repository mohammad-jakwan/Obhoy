"use client";
// One request on the desk: the row in a list (with its own Accept), and the
// open case (the family's own words on top, then the label, Check, Why,
// Needs, Distance, Contact, the map, and the actions: accept, forward, change
// the level or type, bed hold, patient arrived, ask for blood).
import { useEffect, useState } from "react";
import { ambulanceAt, demoTripMs } from "@/help/ambulance";
import { PhoneIcon } from "@/help/icons";
import { DANGER, EQUIP, SPEC, TYPE_NAME, UNIT, missingBloodLabel, pick, type EmergencyType, type Lang } from "@/help/texts";
import { BLOOD_GROUPS, type DeskRequest, type Doctor, type DoctorPick, type Level, type Missing, type Needs, type RoadRoute } from "./api";
import { FORWARD_REASONS, encodeForwardReason, forwardReasonLabel, forwardReasonText, type ForwardReason } from "@/lib/forwardReason";
import { TriageMap } from "./TriageMap";
import { ago, clock, groupPhone, num, timeOfDay, tt, type TriageKey } from "./texts";
import { AskedTag, CheckIcon, CheckTag, ForwardIcon, TIME_TEXT, TimeBar, UrgencyPill, timeTone } from "./ui";

/** True while this hospital still has to answer. */
export const isWaiting = (r: DeskRequest, now: number) => r.status === "waiting" && r.case.status === "asking" && Date.parse(r.deadline) > now;
/** True while the patient is on the way here (or the hold just ended). */
export const isComing = (r: DeskRequest) => r.status === "accepted" && (r.case.status === "accepted" || r.case.status === "hold_expired");

const TIME_CRITICAL = new Set(["heart", "stroke", "snakebite", "poisoning", "breathing"]);
const DOCTOR_KEY = "obhoy.triage.doctor";
export const readDoctor = () => {
  try {
    return localStorage.getItem(DOCTOR_KEY) ?? "";
  } catch {
    return "";
  }
};
export const saveDoctor = (name: string) => {
  try {
    localStorage.setItem(DOCTOR_KEY, name);
  } catch {
    /* private mode: the name is just not remembered */
  }
};

const areaName = (lang: Lang, r: DeskRequest) => (r.case.area ? (lang === "bn" ? r.case.area.nameBn : r.case.area.nameEn) : null);
/** Danger questions answered yes (not the right-now answer, which isn't a sign). */
const yesSigns = (r: DeskRequest) => Object.entries(r.case.danger).filter(([id, v]) => v === true && id !== "words.now").map(([id]) => id);
const sentence = (lang: Lang, s: string) => (lang === "en" && s ? s[0]!.toUpperCase() + s.slice(1) : s);

const TYPES = Object.keys(TYPE_NAME) as EmergencyType[];
const LEVELS: Level[] = ["red", "amber", "green"];
const LEVEL_KEY = { red: "urg.red", amber: "urg.amber", green: "urg.green" } as const;

/** One line per reason the case needs a second look. */
function checkLines(lang: Lang, r: DeskRequest): string[] {
  const c = r.case;
  return (c.check ?? []).map((k) =>
    k === "clash" ? tt(lang, "check.clash", { u: c.aiUrgency ? tt(lang, `ai.${c.aiUrgency}`) : tt(lang, "ai.routine") }) : tt(lang, `check.${k}`),
  );
}

/** The row's one-line summary: the family's own words, or how many danger signs they said yes to. */
function summary(lang: Lang, r: DeskRequest): string {
  if (r.case.freeText) return `“${r.case.freeText}”`;
  const n = yesSigns(r).length;
  return n === 0 ? tt(lang, "row.noSigns") : n === 1 ? tt(lang, "row.oneSign") : tt(lang, "row.signs", { n });
}

/** Why the case has its label, from the family's answers (never the AI alone). */
function whyText(lang: Lang, r: DeskRequest): string {
  const yes = yesSigns(r).filter((id) => id !== "words.now");
  if (yes.length) return yes.map((id) => (DANGER[id] ? pick(lang, DANGER[id]) : id)).join(" ");
  if ((r.case.dangerWords?.length || r.case.ai?.raisedBySafetyNet) && !r.case.wordsDenied) return tt(lang, "ai.net");
  if (r.case.level === "green") return tt(lang, "why.none");
  const asked = Object.keys(DANGER).filter((id) => id.startsWith(`${r.case.type}.`));
  if (asked.some((id) => typeof r.case.danger[id] !== "boolean")) return tt(lang, "why.skipped");
  if (TIME_CRITICAL.has(r.case.type)) return tt(lang, "why.timeCritical");
  return tt(lang, "why.none");
}

/** "CCU (heart) bed, heart specialist, ECG, AB+ blood". */
export function needsText(lang: Lang, n: Needs | undefined): string {
  if (!n) return "—";
  const name = (map: Record<string, { en: string; bn: string }>, k: string) => pick(lang, map[k] ?? { en: k.replace(/_/g, " "), bn: k });
  const parts = [
    ...(n.units[0] ? [tt(lang, "needs.bed", { unit: name(UNIT, n.units[0]) })] : []),
    ...n.specialists.map((s) => name(SPEC, s)),
    ...n.equipment.map((e) => name(EQUIP, e)),
    ...(n.antivenom ? [tt(lang, "needs.antivenom")] : []),
    ...(n.blood ? [tt(lang, "needs.blood", { group: missingBloodLabel(n.blood) })] : []),
  ];
  return sentence(lang, parts.join(", "));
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

/** "AI said: urgent", kept small: the label is what staff act on. */
export function AiNote({ lang, r }: { lang: Lang; r: DeskRequest }) {
  if (!r.case.ai) return null;
  const u = r.case.aiUrgency;
  return <span className="text-xs text-t-ink-3">{u ? tt(lang, "ai.said", { u: tt(lang, `ai.${u}`) }) : tt(lang, "ai.unsure")}</span>;
}

const PRIMARY = "inline-flex items-center justify-center rounded-[4px] bg-t-wine font-semibold text-white hover:brightness-110 disabled:opacity-50";
const SECONDARY = "inline-flex items-center justify-center rounded-[4px] border border-t-line bg-white font-semibold text-t-ink hover:bg-t-hover disabled:opacity-50";
const INPUT = "h-11 w-full rounded-[4px] border border-t-line bg-white px-3 text-[15px] text-t-ink outline-none focus:border-t-ink-2";

/** Accept was refused: what the hospital no longer has. */
export type AcceptResult = { refused: Missing[] } | undefined;

export interface Actions {
  accept: (id: string, pick: DoctorPick) => Promise<AcceptResult>;
  forward: (id: string, reason: string) => Promise<void>;
  change: (id: string, level: Level, type: EmergencyType, reason: string) => Promise<void>;
  arrived: (id: string) => Promise<void>;
  askBlood: (id: string, bags: number, group?: string) => Promise<void>;
  askGroup: (id: string) => Promise<void>;
  /** The road route for the map; null when there is none (a straight line is drawn). */
  route: (id: string) => Promise<RoadRoute | null>;
}

/** The road route for this request, asked once when the case opens. */
function useRoad(id: string, load: Actions["route"]) {
  const [road, setRoad] = useState<{ id: string; route: RoadRoute | null } | null>(null);
  useEffect(() => {
    let live = true;
    void load(id).then((route) => {
      if (live) setRoad({ id, route });
    });
    return () => {
      live = false;
    };
    // `load` is a new function on every render of the app; the request id is what matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  if (!road || road.id !== id) return "loading" as const;
  return road.route;
}

/**
 * Accept: pick the doctor who will see the patient (optional) from the
 * hospital's list, on duty first; with no list, a name can be typed (also
 * optional). A refusal says what is gone and offers Forward.
 */
function AcceptBox({
  lang,
  doctors,
  onAccept,
  onCancel,
  onForwardInstead,
  compact = false,
}: {
  lang: Lang;
  doctors: Doctor[];
  onAccept: (pick: DoctorPick) => Promise<AcceptResult>;
  onCancel: () => void;
  onForwardInstead: () => void;
  compact?: boolean;
}) {
  const [doctorId, setDoctorId] = useState("");
  const [typed, setTyped] = useState(readDoctor);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<Missing[] | null>(null);
  const useList = doctors.length > 0;
  // A typed name is optional, but one letter is not a name.
  const ok = useList || typed.trim().length === 0 || typed.trim().length >= 2;
  async function go() {
    if (!ok) return;
    setBusy(true);
    try {
      let pick: DoctorPick = {};
      if (useList) pick = doctorId ? { doctorId } : {};
      else if (typed.trim()) {
        saveDoctor(typed.trim());
        pick = { doctorName: typed.trim() };
      }
      const out = await onAccept(pick);
      setRefused(out?.refused ?? null);
    } finally {
      setBusy(false);
    }
  }
  const spec = (d: Doctor) => pick(lang, SPEC[d.specialty] ?? { en: d.specialty, bn: d.specialty });
  if (refused) {
    const items = refused.length ? refused.map((m) => missingText(lang, m)).join(", ") : tt(lang, "needs.what");
    return (
      <div role="alert" className={`flex flex-col gap-2 rounded-[4px] border border-t-amber/40 bg-t-amber-soft/60 p-3`}>
        <p className="text-[15px] font-semibold text-t-ink">{tt(lang, "accept.refused", { items })}</p>
        <div className="flex gap-2">
          <button type="button" onClick={onForwardInstead} className={`${PRIMARY} h-11 flex-1 gap-2 px-4 text-[15px]`}>
            <ForwardIcon />
            {tt(lang, "accept.forwardInstead")}
          </button>
          <button type="button" onClick={onCancel} className={`${SECONDARY} h-11 px-4 text-[15px]`}>
            {tt(lang, "common.cancel")}
          </button>
        </div>
      </div>
    );
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void go();
      }}
      className={`flex flex-col gap-2 ${compact ? "" : "rounded-[4px] border border-t-line bg-white p-3"}`}
    >
      <label className="flex flex-col gap-1 text-sm font-semibold text-t-ink-2">
        {tt(lang, "accept.pickDoctor")}
        {useList ? (
          <select autoFocus value={doctorId} onChange={(e) => setDoctorId(e.target.value)} className={`${INPUT} font-normal`}>
            <option value="">{tt(lang, "accept.noDoctor")}</option>
            {doctors.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name} · {spec(d)}
                {d.onDuty ? "" : ` · ${tt(lang, "accept.offDuty")}`}
              </option>
            ))}
          </select>
        ) : (
          <input autoFocus value={typed} onChange={(e) => setTyped(e.target.value)} maxLength={80} placeholder="Dr. …" className={INPUT} />
        )}
      </label>
      {!compact ? <p className="text-xs text-t-ink-3">{tt(lang, "accept.note")}</p> : null}
      <div className="flex gap-2">
        <button type="submit" disabled={!ok || busy} aria-busy={busy} className={`${PRIMARY} h-11 flex-1 px-4 text-[15px]`}>
          {tt(lang, "accept.confirm")}
        </button>
        <button type="button" onClick={onCancel} className={`${SECONDARY} h-11 px-4 text-[15px]`}>
          {tt(lang, "common.cancel")}
        </button>
      </div>
    </form>
  );
}

/**
 * Forward: pick a reason (sent as a key, so the family reads it in their own
 * language) and/or type a short note (shown as typed).
 */
function ForwardBox({ lang, onForward, onCancel, compact = false }: { lang: Lang; onForward: (reason: string) => Promise<void>; onCancel: () => void; compact?: boolean }) {
  const [key, setKey] = useState<ForwardReason | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const ok = key !== null || note.trim().length >= 2;
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (!ok) return;
        setBusy(true);
        try {
          await onForward(encodeForwardReason(key, note));
        } finally {
          setBusy(false);
        }
      }}
      className={`flex flex-col gap-2 ${compact ? "" : "rounded-[4px] border border-t-line bg-white p-3"}`}
    >
      <div className="flex flex-wrap gap-1.5" role="group" aria-label={tt(lang, "forward.reason")}>
        {FORWARD_REASONS.map((k) => {
          const on = key === k;
          return (
            <button
              key={k}
              type="button"
              aria-pressed={on}
              onClick={() => setKey(on ? null : k)}
              className={`min-h-9 rounded-[4px] border px-2.5 text-sm font-medium ${on ? "border-t-ink-2 bg-t-hover text-t-ink" : "border-t-line bg-white text-t-ink-2"}`}
            >
              {forwardReasonLabel(lang, k)}
            </button>
          );
        })}
      </div>
      <label className="flex flex-col gap-1 text-sm font-semibold text-t-ink-2">
        {tt(lang, "forward.note")}
        <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={180} className={INPUT} />
      </label>
      <div className="flex gap-2">
        <button type="submit" disabled={!ok || busy} aria-busy={busy} className={`${SECONDARY} h-11 flex-1 gap-2 px-4 text-[15px]`}>
          <ForwardIcon />
          {tt(lang, "forward.go")}
        </button>
        <button type="button" onClick={onCancel} className={`${SECONDARY} h-11 px-4 text-[15px]`}>
          {tt(lang, "common.cancel")}
        </button>
      </div>
    </form>
  );
}

const CHANGE_REASONS: TriageKey[] = ["change.r.call", "change.r.worse", "change.r.better", "change.r.type"];

/** A nurse sets the level (Critical / Serious / Stable) and type, with a short reason. */
function ChangeBox({
  lang,
  r,
  onChange,
  onCancel,
}: {
  lang: Lang;
  r: DeskRequest;
  onChange: (level: Level, type: EmergencyType, reason: string) => Promise<void>;
  onCancel: () => void;
}) {
  const [level, setLevel] = useState<Level>(r.case.level);
  const [type, setType] = useState<EmergencyType>(r.case.type);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const changed = level !== r.case.level || type !== r.case.type;
  const ok = changed && reason.trim().length >= 2;
  const LEVEL_ON = { red: "border-t-red bg-t-red-soft text-t-red", amber: "border-t-amber bg-t-amber-soft text-t-amber", green: "border-t-green bg-t-green-soft text-t-green" };
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (!ok) return;
        setBusy(true);
        try {
          await onChange(level, type, reason.trim());
        } finally {
          setBusy(false);
        }
      }}
      className="flex flex-col gap-3 rounded-[4px] border border-t-line bg-white p-3"
      aria-label={tt(lang, "change.title")}
    >
      <p className="font-semibold text-t-ink">{tt(lang, "change.title")}</p>
      <div className="flex flex-col gap-1">
        <span className="text-sm font-semibold text-t-ink-2">{tt(lang, "change.level")}</span>
        <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label={tt(lang, "change.level")}>
          {LEVELS.map((l) => (
            <button
              key={l}
              type="button"
              role="radio"
              aria-checked={level === l}
              onClick={() => setLevel(l)}
              className={`h-11 rounded-[4px] border text-[15px] font-semibold ${level === l ? LEVEL_ON[l] : "border-t-line bg-white text-t-ink-2"}`}
            >
              {tt(lang, LEVEL_KEY[l])}
            </button>
          ))}
        </div>
      </div>
      <label className="flex flex-col gap-1 text-sm font-semibold text-t-ink-2">
        {tt(lang, "change.type")}
        <select value={type} onChange={(e) => setType(e.target.value as EmergencyType)} className="h-11 rounded-[4px] border border-t-line bg-white px-3 text-[15px] font-normal text-t-ink">
          {TYPES.map((k) => (
            <option key={k} value={k}>
              {pick(lang, TYPE_NAME[k])}
            </option>
          ))}
        </select>
      </label>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label={tt(lang, "change.reason")}>
        {CHANGE_REASONS.map((k) => {
          const text = tt(lang, k);
          const on = reason === text;
          return (
            <button
              key={k}
              type="button"
              aria-pressed={on}
              onClick={() => setReason(text)}
              className={`min-h-9 rounded-[4px] border px-2.5 text-sm font-medium ${on ? "border-t-ink-2 bg-t-hover text-t-ink" : "border-t-line bg-white text-t-ink-2"}`}
            >
              {text}
            </button>
          );
        })}
      </div>
      <label className="flex flex-col gap-1 text-sm font-semibold text-t-ink-2">
        {tt(lang, "change.reason")}
        <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} className={INPUT} />
      </label>
      <p className="text-xs text-t-ink-3">{tt(lang, "change.note")}</p>
      <div className="flex gap-2">
        <button type="submit" disabled={!ok || busy} aria-busy={busy} className={`${PRIMARY} h-11 flex-1 px-4 text-[15px]`}>
          {tt(lang, "change.save")}
        </button>
        <button type="button" onClick={onCancel} className={`${SECONDARY} h-11 px-4 text-[15px]`}>
          {tt(lang, "common.cancel")}
        </button>
      </div>
    </form>
  );
}

/** One case in a list: urgency, type, summary, distance and age; for a waiting case, the countdown, Accept and the time bar. */
export function CaseRow({
  lang,
  r,
  now,
  selected,
  onOpen,
  actions,
  withForward = false,
  doctors = [],
}: {
  lang: Lang;
  r: DeskRequest;
  now: number;
  selected: boolean;
  onOpen: () => void;
  actions: Actions | null;
  /** The hospital's doctors, for the pick on Accept. */
  doctors?: Doctor[];
  /** Incoming cases: Forward beside Accept on each waiting row. */
  withForward?: boolean;
}) {
  const [open, setOpen] = useState<"none" | "accept" | "forward">("none");
  const accepting = open === "accept";
  const waiting = isWaiting(r, now);
  const coming = isComing(r);
  const left = Date.parse(r.deadline) - now;
  const area = areaName(lang, r);
  const meta = [
    area,
    r.km != null ? tt(lang, "common.km", { n: Math.round(r.km * 10) / 10 }) : null,
    r.tMin != null ? tt(lang, "common.min", { n: Math.round(r.tMin) }) : null,
    tt(lang, "row.sent", { ago: ago(lang, r.sentAt, now) }),
  ].filter(Boolean);

  return (
    <div className={`relative border-l-[3px] ${selected ? "border-l-t-wine bg-t-hover" : "border-l-transparent bg-white/60 hover:bg-t-hover/70"}`}>
      <div className="flex flex-wrap items-center gap-3 px-4 pb-3 pt-3.5">
        <button type="button" onClick={onOpen} aria-current={selected} className="flex min-w-[min(100%,240px)] flex-1 flex-col gap-1 text-left outline-none focus-visible:ring-2 focus-visible:ring-t-ink-2">
          <span className="flex min-w-0 items-center gap-3">
            <UrgencyPill lang={lang} level={r.case.level} />
            <span className="truncate text-[19px] font-semibold leading-tight text-t-ink">{pick(lang, TYPE_NAME[r.case.type])}</span>
            {r.case.check?.length ? <CheckTag lang={lang} title={checkLines(lang, r).join(" ")} /> : null}
            {r.case.askedForHospital ? <AskedTag lang={lang} /> : null}
          </span>
          <span lang={r.case.freeText ? r.case.lang : undefined} className="truncate text-[15px] text-t-ink-2">
            {summary(lang, r)}
          </span>
          <span className="text-[13px] text-t-ink-3">{meta.join(" · ")}</span>
        </button>
        {waiting ? (
          <>
            <div className="ml-auto flex w-[92px] shrink-0 flex-col items-end">
              <span className={`text-[28px] font-bold leading-none tabular-nums ${TIME_TEXT[timeTone(left)]}`}>{clock(lang, left)}</span>
              <span className="mt-1 text-xs text-t-ink-2">{tt(lang, "row.left")}</span>
            </div>
            {actions ? (
              <div className="flex shrink-0 gap-2">
                <button
                  type="button"
                  onClick={() => setOpen((o) => (o === "accept" ? "none" : "accept"))}
                  aria-expanded={accepting}
                  className={`${PRIMARY} h-[46px] ${withForward ? "gap-1.5 px-3.5" : "w-[102px]"} shrink-0 text-[15px]`}
                >
                  {withForward ? <CheckIcon /> : null}
                  {tt(lang, "accept.short")}
                </button>
                {withForward ? (
                  <button
                    type="button"
                    onClick={() => setOpen((o) => (o === "forward" ? "none" : "forward"))}
                    aria-expanded={open === "forward"}
                    className={`${SECONDARY} h-[46px] shrink-0 gap-1.5 px-3.5 text-[15px]`}
                  >
                    <ForwardIcon />
                    {tt(lang, "forward.short")}
                  </button>
                ) : null}
              </div>
            ) : null}
          </>
        ) : coming && r.case.status === "accepted" && r.case.holdUntil ? (
          <div className="ml-auto flex shrink-0 flex-col items-end">
            <span className="text-[22px] font-bold leading-none tabular-nums text-t-ink">{clock(lang, Date.parse(r.case.holdUntil) - now)}</span>
            <span className="mt-1 text-xs text-t-ink-2">{tt(lang, "row.holdLeft")}</span>
          </div>
        ) : null}
      </div>
      {waiting && accepting && actions ? (
        <div className="px-4 pb-3">
          <AcceptBox lang={lang} compact doctors={doctors} onAccept={(d) => actions.accept(r.id, d)} onCancel={() => setOpen("none")} onForwardInstead={() => setOpen("forward")} />
        </div>
      ) : null}
      {waiting && open === "forward" && actions ? (
        <div className="px-4 pb-3">
          <ForwardBox lang={lang} compact onForward={(reason) => actions.forward(r.id, reason)} onCancel={() => setOpen("none")} />
        </div>
      ) : null}
      {waiting ? <TimeBar start={r.sentAt} end={r.deadline} now={now} label={tt(lang, "row.leftFull", { time: clock(lang, left) })} /> : <div className="h-px bg-t-line" />}
    </div>
  );
}

/** A label and its value, as in the picture's "Why critical / Needs / Distance / Contact". */
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[110px_minmax(0,1fr)] items-baseline gap-3">
      <dt className="text-sm font-semibold text-t-ink-2">{label}</dt>
      <dd className="text-[15px] font-semibold text-t-ink">{children}</dd>
    </div>
  );
}

/** The open case, on the right of a list. */
export function CaseDetail({
  lang,
  r,
  now,
  actions,
  hospital,
  doctors = [],
}: {
  lang: Lang;
  r: DeskRequest;
  now: number;
  actions: Actions;
  hospital: { lat: number; lng: number } | null;
  /** The hospital's doctors, for the pick on Accept. */
  doctors?: Doctor[];
}) {
  const [mode, setMode] = useState<"none" | "accept" | "forward">("none");
  const [changing, setChanging] = useState(false);
  const c = r.case;
  const road = useRoad(r.id, actions.route);
  // The demo ambulance (simulated): only while the patient is coming here and the bed is held.
  const ambWay: [number, number][] | null =
    road !== "loading" && hospital ? (road?.points ?? [[c.lat, c.lng], [hospital.lat, hospital.lng]]) : null;
  const waiting = isWaiting(r, now);
  const coming = isComing(r);
  const amb =
    coming && c.status === "accepted" && c.acceptedAt && ambWay
      ? ambulanceAt(ambWay, new Date(c.acceptedAt).getTime(), now, demoTripMs(road && road !== "loading" ? road.minutes : null))
      : null;
  const left = Date.parse(r.deadline) - now;
  const area = areaName(lang, r);
  // The server takes a change while this hospital is asked or has the patient.
  const canChange = r.status === "waiting" || r.status === "accepted";
  const checks = checkLines(lang, r);
  const dc = c.deskChange;

  return (
    <article className="flex min-h-0 flex-1 flex-col" aria-live="polite">
      <div className="-mr-3 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto pr-3 [&>*]:shrink-0">
      {/* The family's exact words first, above the label and the AI's reason. */}
      <div className="rounded-[4px] border-l-[3px] border-l-t-wine bg-t-hover px-4 py-3">
        <p className="text-xs font-semibold text-t-ink-2">{tt(lang, c.freeText ? "case.familyExact" : "case.familySaid")}</p>
        <p lang={c.freeText ? c.lang : undefined} className="mt-1 text-lg leading-snug text-t-ink">
          {c.freeText ? `“${c.freeText}”` : tt(lang, "case.noWords", { type: pick(lang, TYPE_NAME[c.type]) })}
        </p>
      </div>

      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <UrgencyPill lang={lang} level={c.level} />
          {checks.length ? <CheckTag lang={lang} title={checks.join(" ")} /> : null}
          {c.askedForHospital ? <AskedTag lang={lang} /> : null}
          {waiting ? (
            <span className={`text-base font-semibold tabular-nums ${TIME_TEXT[timeTone(left)]}`}>{tt(lang, "row.leftFull", { time: clock(lang, left) })}</span>
          ) : null}
          <span className="ml-auto text-xs text-t-ink-3">{tt(lang, "case.round", { round: r.round, rank: r.rank })}</span>
        </div>
        {waiting ? <TimeBar start={r.sentAt} end={r.deadline} now={now} label={tt(lang, "row.leftFull", { time: clock(lang, left) })} /> : null}
        <div className="flex items-center gap-3">
          <h2 className="flex-1 text-2xl font-semibold leading-tight text-t-ink">{pick(lang, TYPE_NAME[c.type])}</h2>
          {canChange && !changing ? (
            <button type="button" onClick={() => setChanging(true)} className={`${SECONDARY} h-9 px-3 text-sm`}>
              {tt(lang, "change.go")}
            </button>
          ) : null}
        </div>
        <p className="text-[15px] text-t-ink-2">
          {area ? `${area} · ` : ""}
          {tt(lang, "row.sent", { ago: ago(lang, r.sentAt, now) })}
        </p>
      </header>

      {changing ? (
        <ChangeBox
          lang={lang}
          r={r}
          onChange={async (level, type, reason) => {
            await actions.change(r.id, level, type, reason);
            setChanging(false);
          }}
          onCancel={() => setChanging(false)}
        />
      ) : null}

      {checks.length ? (
        <div className="rounded-[4px] border border-t-amber/40 bg-t-amber-soft/60 px-3 py-2 text-sm text-t-ink">
          <p className="font-semibold">{tt(lang, "check.title")}</p>
          {checks.map((line) => (
            <p key={line}>{line}</p>
          ))}
          {c.check?.includes("clash") ? (
            <>
              {c.dangerWords?.length ? <p className="text-t-ink-2">{tt(lang, "check.words", { words: c.dangerWords.map((w) => `“${w}”`).join(", ") })}</p> : null}
              {c.ai?.why ? <p className="text-t-ink-2">{tt(lang, "check.aiWhy", { why: pick(lang, c.ai.why) })}</p> : null}
            </>
          ) : null}
        </div>
      ) : null}

      {dc ? (
        <p className="rounded-[4px] border border-t-line bg-white px-3 py-2 text-sm text-t-ink-2">
          {tt(lang, dc.here ? "change.here" : "change.there", {
            time: timeOfDay(lang, dc.at),
            from: `${tt(lang, LEVEL_KEY[dc.from.level])}, ${pick(lang, TYPE_NAME[dc.from.type])}`,
            to: `${tt(lang, LEVEL_KEY[dc.to.level])}, ${pick(lang, TYPE_NAME[dc.to.type])}`,
            reason: dc.reason,
          })}
        </p>
      ) : null}

      <dl className="flex flex-col gap-2.5">
        <Field label={tt(lang, `case.why.${c.level}`)}>
          <span>{whyText(lang, r)}</span>
          {c.wordsDenied ? <span className="mt-0.5 block text-xs font-normal text-t-ink-3">{tt(lang, "check.denied")}</span> : null}
          {c.ai ? (
            <span className="mt-0.5 block text-xs font-normal text-t-ink-3">
              <AiNote lang={lang} r={r} />
              {c.ai.why ? ` · ${pick(lang, c.ai.why)}` : ""}
            </span>
          ) : null}
        </Field>
        <Field label={tt(lang, "case.needs")}>{needsText(lang, c.needs)}</Field>
        <Field label={tt(lang, "case.distance")}>
          {r.km != null && r.tMin != null
            ? tt(lang, "case.distanceValue", { km: tt(lang, "common.km", { n: Math.round(r.km * 10) / 10 }), time: tt(lang, "common.min", { n: Math.round(r.tMin) }) })
            : "—"}
        </Field>
        <Field label={tt(lang, "case.contact")}>
          {c.phone ? (
            <a href={`tel:${c.phone}`} className="inline-flex items-center gap-1.5 text-t-ink underline-offset-2 hover:underline">
              <PhoneIcon size={16} /> {num(lang, groupPhone(c.phone))}
            </a>
          ) : waiting ? (
            tt(lang, "case.contactLater")
          ) : (
            <span className="font-normal text-t-ink-2">{tt(lang, "case.contactClosed")}</span>
          )}
        </Field>
        {c.bloodGroup || c.bloodGroupAsk || waiting || coming ? (
          <Field label={tt(lang, "case.blood")}>
            {!c.bloodGroup ? tt(lang, "case.bloodNone") : c.bloodGroup === "unknown" ? tt(lang, "case.bloodUnknown") : c.bloodGroup}
            {c.compatibleBags != null && c.compatibleLabel ? (
              <span className="block text-sm font-normal text-t-ink-2">
                {tt(lang, "case.bags", { n: c.compatibleBags, label: tt(lang, `stock.${c.compatibleLabel}`) })}
              </span>
            ) : null}
            <GroupAskLine lang={lang} r={r} canAsk={waiting || coming} onAsk={() => actions.askGroup(r.id)} />
          </Field>
        ) : null}
      </dl>

      {r.missing.length ? (
        <div className="rounded-[4px] border border-t-line bg-white px-3 py-2 text-sm text-t-ink-2">
          <p className="font-semibold text-t-ink">{tt(lang, "case.lacks", { items: r.missing.map((m) => missingText(lang, m)).join(", ") })}</p>
          <p>{tt(lang, "case.lacksNote")}</p>
        </div>
      ) : null}

      <TriageMap
        key={r.id}
        patient={c.live ? { lat: c.live.lat, lng: c.live.lng } : { lat: c.lat, lng: c.lng }}
        live={!!c.live}
        hospital={hospital}
        road={road !== "loading" && road ? road.points : null}
        ambulance={amb ? amb.point : null}
        label={tt(lang, "case.map")}
      />
      {amb ? (
        <p className="-mt-2 flex items-start gap-2 text-xs text-t-ink-2" role="status">
          <span className="rounded-[3px] border border-t-line bg-white px-1 font-bold tracking-wide text-t-ink-2">{tt(lang, "amb.tag")}</span>
          <span>
            {amb.done ? tt(lang, "amb.done") : tt(lang, "amb.left", { time: clock(lang, amb.leftMs) })} {tt(lang, "amb.note")}
          </span>
        </p>
      ) : null}
      {hospital && road !== "loading" ? (
        <p className="-mt-2 text-xs text-t-ink-2">
          {road
            ? tt(lang, "case.road", { km: tt(lang, "common.km", { n: road.km }), time: tt(lang, "common.min", { n: road.minutes }) })
            : tt(lang, "case.roadNone")}
        </p>
      ) : null}
      {c.live ? <p className="-mt-2 text-xs text-t-ink-2">{tt(lang, "case.mapLive", { time: timeOfDay(lang, c.live.at) })}</p> : null}

      {waiting ? null : coming || (r.status === "accepted" && c.status === "arrived") ? (
        <Hold lang={lang} r={r} now={now} actions={actions} />
      ) : (
        <p className="rounded-[4px] border border-t-line bg-white px-3 py-2 text-sm text-t-ink-2">
          {c.status === "cancelled" && r.status !== "redirected" && r.status !== "timed_out"
            ? tt(lang, "state.cancelled")
            : r.status === "redirected"
            ? tt(lang, "state.redirected", { reason: forwardReasonText(lang, r.redirectReason) })
            : r.status === "withdrawn"
              ? tt(lang, "state.withdrawn")
              : r.status === "timed_out" || (r.status === "waiting" && c.status === "asking")
                ? tt(lang, "state.timed_out")
                : tt(lang, "state.closed")}
        </p>
      )}
      </div>

      {/* Kept in view below the scrolling details, as in the picture. */}
      {waiting ? (
        <div className="shrink-0 pt-4">
        {mode === "accept" ? (
          <AcceptBox lang={lang} doctors={doctors} onAccept={(d) => actions.accept(r.id, d)} onCancel={() => setMode("none")} onForwardInstead={() => setMode("forward")} />
        ) : mode === "forward" ? (
          <ForwardBox lang={lang} onForward={(reason) => actions.forward(r.id, reason)} onCancel={() => setMode("none")} />
        ) : (
          <div className="flex gap-3">
            <button type="button" onClick={() => setMode("accept")} className={`${PRIMARY} h-[50px] flex-[1.5] px-4 text-base`}>
              {tt(lang, "accept.go")}
            </button>
            <button type="button" onClick={() => setMode("forward")} className={`${SECONDARY} h-[50px] flex-1 px-4 text-base`}>
              {tt(lang, "forward.short")}
            </button>
          </div>
        )}
        </div>
      ) : null}
    </article>
  );
}

/**
 * Asking the family for the patient's blood group, when it isn't known: the
 * button, then "waiting for their answer", then the answer (it comes back live).
 */
function GroupAskLine({ lang, r, canAsk, onAsk }: { lang: Lang; r: DeskRequest; canAsk: boolean; onAsk: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const c = r.case;
  const ask = c.bloodGroupAsk;
  const known = !!c.bloodGroup && c.bloodGroup !== "unknown";
  const line =
    ask && !ask.answered
      ? tt(lang, ask.here ? "group.asked" : "group.askedThere", { time: timeOfDay(lang, ask.at) })
      : ask?.answered && ask.answeredAt
        ? ask.answer === "unknown"
          ? tt(lang, "group.dontKnow", { time: timeOfDay(lang, ask.answeredAt) })
          : tt(lang, "group.answered", { group: ask.answer ?? "", time: timeOfDay(lang, ask.answeredAt) })
        : null;
  const showButton = canAsk && !known && !(ask && !ask.answered);
  return (
    <>
      {line ? <span className={`mt-0.5 block text-sm ${ask?.answered ? "font-semibold text-t-ink" : "font-normal text-t-ink-2"}`}>{line}</span> : null}
      {showButton ? (
        <button
          type="button"
          disabled={busy}
          aria-busy={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await onAsk();
            } finally {
              setBusy(false);
            }
          }}
          className={`${SECONDARY} mt-1.5 h-9 px-3 text-sm`}
        >
          {tt(lang, "group.ask")}
        </button>
      ) : null}
    </>
  );
}

/** After this long with no answer the desk may ask the family for donors again (as the server). */
const DONOR_ASK_WAIT_MS = 30 * 60_000;

/** The 30-minute bed hold, "Patient arrived", and asking the family for blood. */
function Hold({ lang, r, now, actions }: { lang: Lang; r: DeskRequest; now: number; actions: Actions }) {
  const c = r.case;
  const [busy, setBusy] = useState(false);
  // The family's answer can arrive live: fill the group in if the nurse hasn't chosen one yet.
  const familyGroup = (BLOOD_GROUPS as readonly string[]).includes(c.bloodGroup ?? "") ? c.bloodGroup! : "";
  const [group, setGroup] = useState(familyGroup);
  const [seenGroup, setSeenGroup] = useState(familyGroup);
  if (familyGroup !== seenGroup) {
    setSeenGroup(familyGroup);
    if (!group && familyGroup) setGroup(familyGroup);
  }
  const [bags, setBags] = useState(1);
  const [confirmArrived, setConfirmArrived] = useState(false);
  // One ask at a time: the newest waits for the family's answer (or 30 min).
  const lastAsk = r.bloodRequests[0];
  const askWaiting = !!lastAsk && !lastAsk.reply && now - Date.parse(lastAsk.at) < DONOR_ASK_WAIT_MS;

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="flex flex-col gap-3 rounded-[4px] border border-t-line bg-white p-4">
      {c.status === "accepted" ? (
        <>
          <p className="text-lg font-semibold text-t-ink">{tt(lang, "hold.title")}</p>
          {c.doctorName ? <p className="text-sm text-t-ink-2">{tt(lang, "hold.by", { doctor: c.doctorName })}</p> : null}
          {c.holdUntil && c.acceptedAt ? (
            <>
              <p className={`text-base font-semibold tabular-nums ${TIME_TEXT[timeTone(Date.parse(c.holdUntil) - now)]}`}>
                {tt(lang, "hold.left", { time: clock(lang, Date.parse(c.holdUntil) - now) })}
              </p>
              <TimeBar start={c.acceptedAt} end={c.holdUntil} now={now} label={tt(lang, "hold.left", { time: clock(lang, Date.parse(c.holdUntil) - now) })} />
            </>
          ) : null}
        </>
      ) : c.status === "hold_expired" ? (
        <p className="text-sm text-t-ink-2">{tt(lang, "hold.ended")}</p>
      ) : c.arrivedAt ? (
        <p className="text-lg font-semibold text-t-ink">{tt(lang, "arrived.done", { time: timeOfDay(lang, c.arrivedAt) })}</p>
      ) : null}

      {(c.status === "accepted" || c.status === "hold_expired") && confirmArrived ? (
        <div role="group" aria-label={tt(lang, "arrived.ask")} className="flex flex-col gap-2 rounded-[4px] border border-t-line bg-white p-3">
          <p className="text-[15px] font-semibold text-t-ink">{tt(lang, "arrived.ask")}</p>
          <div className="flex gap-2">
            <button
              type="button"
              autoFocus
              disabled={busy}
              aria-busy={busy}
              onClick={() => run(async () => {
                await actions.arrived(r.id);
                setConfirmArrived(false);
              })}
              className={`${PRIMARY} h-11 flex-1 px-4 text-[15px]`}
            >
              {tt(lang, "common.yes")}
            </button>
            <button type="button" onClick={() => setConfirmArrived(false)} className={`${SECONDARY} h-11 px-4 text-[15px]`}>
              {tt(lang, "common.no")}
            </button>
          </div>
        </div>
      ) : c.status === "accepted" || c.status === "hold_expired" ? (
        <button type="button" disabled={busy} onClick={() => setConfirmArrived(true)} className={`${PRIMARY} h-[50px] text-base`}>
          {tt(lang, "arrived.go")}
        </button>
      ) : null}

      <div className="flex flex-col gap-2 border-t border-t-line pt-3">
        <h3 className="font-semibold text-t-ink">{tt(lang, "blood.title")}</h3>
        <p className="text-xs text-t-ink-3">{tt(lang, "blood.note")}</p>
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-sm font-semibold text-t-ink-2">
            {tt(lang, "blood.group")}
            <select value={group} onChange={(e) => setGroup(e.target.value)} className="h-11 rounded-[4px] border border-t-line bg-white px-3 text-base font-normal text-t-ink">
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
          <div className="flex flex-col gap-1 text-sm font-semibold text-t-ink-2">
            {tt(lang, "blood.bags")}
            <div className="flex items-center gap-1">
              <button type="button" aria-label={tt(lang, "bloodp.less")} onClick={() => setBags((b) => Math.max(1, b - 1))} className={`${SECONDARY} h-11 w-11 text-xl`}>
                −
              </button>
              <span className="w-8 text-center text-lg tabular-nums text-t-ink">{num(lang, bags)}</span>
              <button type="button" aria-label={tt(lang, "bloodp.more")} onClick={() => setBags((b) => Math.min(10, b + 1))} className={`${SECONDARY} h-11 w-11 text-xl`}>
                +
              </button>
            </div>
          </div>
        </div>
        <button type="button" disabled={busy || !group || askWaiting} aria-busy={busy} onClick={() => run(() => actions.askBlood(r.id, bags, group || undefined))} className={`${SECONDARY} h-11 w-full px-4`}>
          {group ? tt(lang, "blood.go", { n: bags, group }) : tt(lang, "blood.pickGroup")}
        </button>
        {askWaiting ? <p className="text-sm font-semibold text-t-ink-2">{tt(lang, "blood.waiting")}</p> : null}
        {lastAsk?.reply ? (
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[4px] bg-t-amber-soft px-3 py-2 text-sm font-semibold text-t-ink">
            {tt(lang, lastAsk.reply.answer === "coming" ? "blood.updateStock" : "blood.updateStockNone")}
            <a href="#blood" className="text-t-wine underline">
              {tt(lang, "blood.openStock")}
            </a>
          </p>
        ) : null}
        {r.bloodRequests.map((b) => (
          <p key={b.at} className="text-sm text-t-ink-2">
            {tt(lang, "blood.asked", { n: b.bags, group: b.group ?? "", time: timeOfDay(lang, b.at) })}
            {b.reply ? (
              <span className="block font-semibold text-t-ink">{tt(lang, b.reply.answer === "coming" ? "blood.replyComing" : "blood.replyNone", { time: timeOfDay(lang, b.reply.at) })}</span>
            ) : null}
          </p>
        ))}
      </div>
    </section>
  );
}
