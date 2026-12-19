"use client";
// Screen 4: live status. Socket.io pushes every change (the family's room is
// keyed by the case code); a slow poll covers a dropped connection.
import { useEffect, useMemo, useState } from "react";
import { io } from "socket.io-client";
import { DEMO_TRIP_MAX_MS, ambulanceAt, demoTripMs, type RoadRoute } from "./ambulance";
import { ApiError, SOCKET_URL, answerBloodGroup, answerDonors, cancelCase, getFirstAid, getRoute, getStatus, sendLocation, type BloodInfo, type FamilyStatus, type FirstAidCard, type HospitalBrief, type Missing } from "./api";
import { forwardReasonText } from "@/lib/forwardReason";
import { PhoneIcon } from "./icons";
import { Note, type CaseTone } from "./Shell";
import { StatusMap } from "./StatusMap";
import { EQUIP, SPEC, TIPS, TIP_INJURY_NO_BLEEDING, TYPE_NAME, UNIT, bnDigits, missingBloodLabel, pick, t, type Lang, type TextKey } from "./texts";

const POLL_MS = 15_000;
/** How often the phone's GPS point is sent while the case is open. */
const LIVE_MS = 10_000;

/** 01000000101 → 01000-000101, as the handover asks for phone numbers. */
const groupPhone = (p: string) => (p.length === 11 ? `${p.slice(0, 5)}-${p.slice(5)}` : p);
const num = (lang: Lang, n: number | string) => (lang === "bn" ? bnDigits(n) : String(n));
const taka = (lang: Lang, n: number) => `${lang === "bn" ? "৳" : "Tk "}${num(lang, n.toLocaleString("en-IN"))}`;

function clock(lang: Lang, ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  const text = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  return num(lang, text);
}

function ago(lang: Lang, iso: string | null, now: number): string | null {
  if (!iso) return null;
  const min = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60_000));
  if (min < 1) return t(lang, "status.ago.now");
  if (min < 120) return t(lang, "status.ago.min", { n: min });
  return t(lang, "status.ago.h", { n: Math.round(min / 60) });
}

function missingText(lang: Lang, m: Missing): string {
  if (m.kind === "specialist") return t(lang, "missing.specialist", { item: pick(lang, SPEC[m.item] ?? { en: m.item, bn: m.item }) });
  if (m.kind === "equipment") return t(lang, "missing.equipment", { item: pick(lang, EQUIP[m.item] ?? { en: m.item, bn: m.item }) });
  if (m.kind === "blood") return t(lang, "missing.blood", { item: missingBloodLabel(m.item) });
  if (m.kind === "bed") return t(lang, "missing.bed");
  if (m.kind === "blood_bank") return t(lang, "missing.blood_bank");
  return t(lang, "missing.antivenom");
}

function BloodLine({ lang, b, now }: { lang: Lang; b: BloodInfo; now: number }) {
  const label = t(lang, `stock.${b.label}` as TextKey);
  const line =
    b.exactBags === null
      ? t(lang, "status.bloodUnknown", { label, compatible: b.compatibleBags })
      : t(lang, "status.blood", { group: b.group, label, exact: b.exactBags, compatible: b.compatibleBags });
  const checked = ago(lang, b.updatedAt, now);
  const tone = b.label === "Available" ? "text-wine" : "text-amber";
  return (
    <p className="text-sm">
      <span className={`font-semibold ${tone}`}>{line}</span>
      {checked ? <span className="text-ink-2"> · {t(lang, "status.checked", { ago: checked })}</span> : null}
    </p>
  );
}

function HospitalCard({
  lang,
  h,
  km,
  tMin,
  blood,
  now,
  reason,
  children,
}: {
  lang: Lang;
  h: HospitalBrief | Omit<HospitalBrief, "price">;
  km?: number | null;
  tMin?: number | null;
  blood?: BloodInfo | null;
  now: number;
  /** Why this hospital is on the family's list ("Nearest", "More free beds", ...). */
  reason?: FamilyStatus["asked"][number]["reason"];
  children?: React.ReactNode;
}) {
  const price = "price" in h ? h.price : undefined;
  const [donorNote, setDonorNote] = useState(false);
  return (
    <div className="tile flex flex-col gap-1.5 p-3">
      <div className="flex items-start gap-2">
        <div className="flex-1">
          <p className="text-lg font-bold leading-tight">{lang === "bn" ? h.nameBn : h.nameEn}</p>
          <p className="text-sm text-ink-2">
            {t(lang, h.kind === "government" ? "common.government" : "common.private")} · {lang === "bn" ? h.addressBn : h.addressEn}
          </p>
          {km != null && tMin != null ? (
            <p className="text-sm text-ink-2">
              {t(lang, "status.travel", { time: t(lang, "common.min", { n: Math.round(tMin) }), km: t(lang, "common.km", { n: Math.round(km * 10) / 10 }) })}
            </p>
          ) : null}
          {reason ? <p className="text-sm font-semibold text-ink">{t(lang, `reason.${reason}` as TextKey)}</p> : null}
        </div>
        <a href={`tel:${h.phone}`} className="flex h-11 shrink-0 items-center gap-1.5 rounded-full border border-wine px-3 font-semibold text-wine">
          <PhoneIcon size={18} />
          {t(lang, "common.call")}
        </a>
      </div>
      <p className="text-xs text-ink-2">{num(lang, groupPhone(h.phone))}</p>
      {price !== undefined ? (
        <p className="text-sm text-ink-2">
          {price
            ? t(lang, "status.cost", { deposit: taka(lang, price.depositBdt), min: taka(lang, price.minBdt), max: taka(lang, price.maxBdt) })
            : t(lang, "status.cost.none")}
        </p>
      ) : null}
      {blood ? <BloodLine lang={lang} b={blood} now={now} /> : null}
      {blood && blood.label !== "Available" ? (
        <div className="flex flex-col gap-1.5">
          <div className="flex gap-2">
            <a href={`tel:${h.phone}`} className="flex h-11 flex-1 items-center justify-center rounded-full border border-line bg-white text-sm font-semibold">
              {t(lang, "status.bloodBank")}
            </a>
            <button type="button" onClick={() => setDonorNote(true)} className="h-11 flex-1 rounded-full border border-line bg-white text-sm font-semibold">
              {t(lang, "status.donors")}
            </button>
          </div>
          {donorNote ? <Note tone="amber">{t(lang, "status.donors.soon")}</Note> : null}
        </div>
      ) : null}
      {children}
    </div>
  );
}

/** The red 999 box: a closed case's notice, or a partial match. */
function Call999({ lang, title, body }: { lang: Lang; title: string; body: string }) {
  return (
    <section className="flex flex-col gap-2 rounded-[26px] border-2 border-danger bg-danger-soft p-4">
      <p className="text-xl font-bold text-danger">{title}</p>
      <p className="text-ink">{body}</p>
      <a href="tel:999" className="flex h-12 items-center justify-center gap-2 rounded-full bg-danger text-lg font-bold text-white">
        <PhoneIcon /> {t(lang, "common.call999")}
      </a>
    </section>
  );
}

const BLOOD_CHIPS = ["A+", "B+", "O+", "AB+", "A-", "B-", "O-", "AB-"];

/**
 * A hospital asks for the patient's blood group: 8 groups and "Don't know".
 * The answer goes straight to the hospitals; the live status then drops the card.
 */
function GroupAsk({ lang, code, ask, now, onSent }: { lang: Lang; code: string; ask: NonNullable<FamilyStatus["bloodGroupAsk"]>; now: number; onSent: (group: string) => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  async function pick(group: string) {
    if (busy) return;
    setBusy(group);
    setFailed(false);
    try {
      await answerBloodGroup(code, group);
      onSent(group);
    } catch (e) {
      // Already answered (on another phone, or a double tap): nothing more to do.
      if (e instanceof ApiError && e.body.reason === "no_ask") onSent(group);
      else setFailed(true);
    } finally {
      setBusy(null);
    }
  }
  return (
    <section className="glass flex flex-col gap-2.5 border-2 border-wine p-4" role="alert">
      <p className="flex items-center gap-2 text-sm text-ink-2">
        <span className="rounded-full bg-wine px-3 py-0.5 text-xs font-bold text-white">{t(lang, "groupAsk.new")}</span>
        {t(lang, "groupAsk.who", { hospital: lang === "bn" ? ask.hospital.nameBn : ask.hospital.nameEn, ago: ago(lang, ask.at, now) ?? "" })}
      </p>
      <p className="text-xl font-bold leading-snug">{t(lang, "groupAsk.title")}</p>
      <p className="text-[15px] text-ink-2">{t(lang, "groupAsk.tap")}</p>
      <div className="grid grid-cols-4 gap-2">
        {[...BLOOD_CHIPS, "unknown"].map((g) => (
          <button
            key={g}
            type="button"
            disabled={!!busy}
            aria-busy={busy === g}
            onClick={() => pick(g)}
            className={`h-12 rounded-2xl font-semibold disabled:opacity-60 ${g === "unknown" ? "col-span-4 text-base" : "text-lg"} ${
              busy === g ? "border-2 border-wine bg-wine-soft text-wine" : "border border-line bg-white text-ink"
            }`}
          >
            {g === "unknown" ? t(lang, "blood.unknown") : g}
          </button>
        ))}
      </div>
      <p className="text-xs text-ink-2">{t(lang, "groupAsk.note")}</p>
      {failed ? <Note tone="amber">{t(lang, "groupAsk.failed")}</Note> : null}
    </section>
  );
}

/** The family's answer to the hospital's ask for donors: coming, or none found. */
function DonorAnswer({ lang, code, reply }: { lang: Lang; code: string; reply: "coming" | "none" | null }) {
  const [busy, setBusy] = useState<"coming" | "none" | null>(null);
  const [sent, setSent] = useState<"coming" | "none" | null>(null);
  const [failed, setFailed] = useState(false);
  const done = reply ?? sent;
  async function send(answer: "coming" | "none") {
    if (busy) return;
    setBusy(answer);
    setFailed(false);
    try {
      await answerDonors(code, answer);
      setSent(answer);
    } catch (e) {
      // Already answered (on another phone, or a double tap): nothing more to do.
      if (e instanceof ApiError && e.body.reason === "no_ask") setSent(answer);
      else setFailed(true);
    } finally {
      setBusy(null);
    }
  }
  if (done) return <p className="mt-2 px-1 text-sm font-semibold text-ink">{t(lang, done === "coming" ? "donors.sentComing" : "donors.sentNone")}</p>;
  return (
    <div className="mt-2.5 flex flex-col gap-2">
      <div className="grid grid-cols-2 gap-2">
        {(["coming", "none"] as const).map((a) => (
          <button
            key={a}
            type="button"
            disabled={!!busy}
            aria-busy={busy === a}
            onClick={() => send(a)}
            className={`min-h-12 rounded-2xl px-3 text-[15px] font-semibold disabled:opacity-60 ${busy === a ? "border-2 border-wine bg-wine-soft text-wine" : "border border-line bg-white text-ink"}`}
          >
            {t(lang, a === "coming" ? "donors.coming" : "donors.none")}
          </button>
        ))}
      </div>
      {failed ? <Note tone="amber">{t(lang, "groupAsk.failed")}</Note> : null}
    </div>
  );
}

/** "Cancel this request", then "Are you sure?" with what cancelling means now. */
function CancelBox({ lang, code, accepted, onDone }: { lang: Lang; code: string; accepted: boolean; onDone: () => void }) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  async function go() {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    try {
      await cancelCase(code);
      onDone();
    } catch (e) {
      // Closed meanwhile (accepted elsewhere, or arrived): the live status shows what happened.
      if (e instanceof ApiError && e.body.reason === "closed") onDone();
      else setProblem((e instanceof ApiError && e.messageIn(lang)) || t(lang, "common.error"));
    } finally {
      setBusy(false);
    }
  }
  if (!asking) {
    return (
      <button type="button" onClick={() => setAsking(true)} className="h-12 rounded-full border border-line bg-white/80 font-semibold text-ink">
        {t(lang, "cancel.go")}
      </button>
    );
  }
  return (
    <section className="glass flex flex-col gap-2 border-2 border-wine p-4" role="alertdialog" aria-label={t(lang, "cancel.sure")}>
      <p className="text-lg font-bold">{t(lang, "cancel.sure")}</p>
      <p className="text-[15px] text-ink">{t(lang, accepted ? "cancel.accepted" : "cancel.asking")}</p>
      <div className="flex gap-2">
        <button type="button" onClick={() => setAsking(false)} className="h-12 flex-1 rounded-full bg-wine font-semibold text-white">
          {t(lang, "cancel.no")}
        </button>
        <button type="button" disabled={busy} aria-busy={busy} onClick={go} className="h-12 flex-1 rounded-full border-2 border-wine bg-white font-semibold text-wine disabled:opacity-60">
          {t(lang, "cancel.yes")}
        </button>
      </div>
      {problem ? <Note tone="amber">{problem}</Note> : null}
    </section>
  );
}

/** "While you wait": the card's 2 or 3 steps, its call-999 line, the sources and the disclaimer. */
function FirstAidBox({ lang, card }: { lang: Lang; card: FirstAidCard }) {
  const sources = card.sources.join(t(lang, "aid.and"));
  return (
    <section className="glass p-4" aria-label={t(lang, "status.tip")}>
      <p className="text-lg font-semibold">{t(lang, "status.tip")}</p>
      <ol className="mt-3 space-y-3">
        {card.steps.map((step, i) => (
          <li key={i} className="flex items-start gap-3">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 border-wine text-sm font-semibold text-wine" aria-hidden>
              {num(lang, i + 1)}
            </span>
            <span className="pt-1 text-[15px] text-ink">{step}</span>
          </li>
        ))}
      </ol>
      {card.ifPressureFails ? (
        <details className="mt-3 rounded-2xl border border-line bg-white/70 px-3 py-2">
          <summary className="cursor-pointer text-[15px] font-semibold text-ink">{t(lang, "aid.ifPressureFails")}</summary>
          <p className="mt-2 text-[15px] text-ink">{card.ifPressureFails}</p>
        </details>
      ) : null}
      <p className="mt-3 text-sm font-semibold text-danger">{card.call999}</p>
      <p className="mt-2 text-xs text-ink-2">
        {sources ? `${t(lang, "aid.from", { sources })} ` : ""}
        {card.disclaimer}
      </p>
    </section>
  );
}

/**
 * The screen's colour on the status page: green once a bed is confirmed (or
 * the patient arrived), red when 999 comes first (nobody could take it, the
 * hold ran out, or no hospital nearby has everything), else the case's level.
 * Neutral after the family cancelled, and for a Critical case a hospital has
 * taken: it is still an emergency, so only the "Bed confirmed" badge is green.
 */
export function statusTone(s: FamilyStatus): CaseTone | null {
  if (s.status === "accepted" && s.level === "red") return null;
  if (s.status === "accepted" || s.status === "arrived") return "green";
  if (s.status === "cancelled") return null;
  if (s.status !== "asking" || s.match === "partial") return "red";
  return s.level;
}

/** `onClosed` runs once the case is over, so the phone can forget it. */
export function StatusView({
  lang,
  code,
  onClosed,
  onStatus,
  shareLive = false,
  onStopLive,
}: {
  lang: Lang;
  code: string;
  onClosed?: () => void;
  /** The family allowed location: send the phone's GPS point every 10 seconds while the case is open. */
  shareLive?: boolean;
  /** "Stop" on the sharing line. */
  onStopLive?: () => void;
  /** The case's status and screen colour each time they change (the line after Back, the Shell's colour). */
  onStatus?: (status: FamilyStatus["status"], tone: CaseTone | null) => void;
}) {
  const [s, setS] = useState<FamilyStatus | null>(null);
  const [offset, setOffset] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [online, setOnline] = useState(true);
  const [notFound, setNotFound] = useState(false);
  // The group this phone sent, and which ask it answered (a later ask shows again).
  const [groupSent, setGroupSent] = useState<{ group: string; ask: string } | null>(null);

  useEffect(() => {
    let alive = true;
    const apply = (next: FamilyStatus) => {
      if (!alive) return;
      setS(next);
      setOffset(new Date(next.serverTime).getTime() - Date.now());
    };
    const load = () =>
      getStatus(code)
        .then((x) => {
          apply(x);
          setOnline(true);
        })
        .catch((e) => {
          if (e instanceof ApiError && e.status === 404) setNotFound(true);
          else setOnline(false);
        });
    void load();
    const socket = io(SOCKET_URL, { auth: { caseCode: code }, transports: ["websocket", "polling"] });
    socket.on("case:status", apply);
    // The phone's own point coming back (this phone, or another with the same link).
    socket.on("case:location", (p: { lat: number; lng: number; at: string }) => setS((cur) => (cur ? { ...cur, live: p } : cur)));
    socket.on("connect", () => {
      setOnline(true);
      void load();
    });
    socket.on("disconnect", () => setOnline(false));
    const poll = setInterval(load, POLL_MS);
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      alive = false;
      socket.disconnect();
      clearInterval(poll);
      clearInterval(tick);
    };
  }, [code]);

  const closed = !!s?.closedAt;

  // Live location: the phone's GPS point every 10 seconds while the case is open
  // (asking or a bed held), never after it closes. GPS off or refused: nothing is
  // sent and the maps keep the place the family set.
  const open = s?.status === "asking" || s?.status === "accepted";
  useEffect(() => {
    if (!shareLive || !open || typeof navigator === "undefined" || !("geolocation" in navigator)) return;
    let alive = true;
    const once = () =>
      navigator.geolocation.getCurrentPosition(
        (p) => {
          if (!alive) return;
          sendLocation(code, { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }).catch(() => undefined);
        },
        () => undefined,
        { enableHighAccuracy: true, timeout: 8_000, maximumAge: 5_000 },
      );
    once();
    const timer = setInterval(once, LIVE_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [shareLive, open, code]);
  const status = s?.status;
  const tone = s ? statusTone(s) : null;
  useEffect(() => {
    if (status) onStatus?.(status, tone);
  }, [status, tone, onStatus]);
  useEffect(() => {
    if (closed) onClosed?.();
  }, [closed, onClosed]);

  const serverNow = now + offset;

  // After an accept: the road route (asked once per accept) and the demo ambulance on it.
  const acceptedAt = s?.status === "accepted" ? (s.accepted?.acceptedAt ?? null) : null;
  const [road, setRoad] = useState<{ at: string; route: RoadRoute | null } | null>(null);
  useEffect(() => {
    if (!acceptedAt) return;
    let alive = true;
    getRoute(code).then(
      (r) => alive && setRoad({ at: acceptedAt, route: r.route }),
      () => alive && setRoad({ at: acceptedAt, route: null }),
    );
    return () => {
      alive = false;
    };
  }, [code, acceptedAt]);
  // While hospitals are asked: the first-aid card, once per language (the
  // backend keeps it too). No card yet, or none: the short tip as before.
  const asking = s?.status === "asking";
  // null: the backend has cards switched off (FIRST_AID_ENABLED), so the tip stays.
  const [aid, setAid] = useState<Partial<Record<Lang, FirstAidCard | null>>>({});
  const haveAid = aid[lang] !== undefined;
  useEffect(() => {
    if (!asking || haveAid) return;
    let alive = true;
    getFirstAid(code, lang).then(
      (r) => alive && setAid((m) => ({ ...m, [lang]: r.card })),
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, [asking, haveAid, code, lang]);
  const aidCard = asking ? (aid[lang] ?? null) : null;

  const route = road && road.at === acceptedAt ? road.route : null;
  const roadKnown = !!road && road.at === acceptedAt;
  const rounds = useMemo(() => {
    const by = new Map<number, FamilyStatus["asked"]>();
    for (const q of s?.asked ?? []) by.set(q.round, [...(by.get(q.round) ?? []), q]);
    return [...by.entries()].sort((a, b) => b[0] - a[0]);
  }, [s]);

  if (notFound) return <Note tone="amber">{t(lang, "status.notFound")}</Note>;
  if (!s) return <p className="py-10 text-center text-ink-2">…</p>;

  const lastForward = s.status === "asking" ? [...s.asked].reverse().find((q) => q.status === "redirected" && q.round === s.round - 1) : undefined;
  const acceptedAsk = s.accepted ? s.asked.find((q) => q.hospital.id === s.accepted!.hospital.id) : undefined;
  const hName = (h: { nameBn: string; nameEn: string }) => (lang === "bn" ? h.nameBn : h.nameEn);
  // The accepted hospital asking the family for blood donors (newest ask).
  const bloodAsk = s.accepted
    ? [...s.timeline].reverse().find((e) => e.kind === "blood_requested" && e.data.hospitalId === s.accepted!.hospital.id)
    : undefined;
  // The family's answer to that ask, if given.
  const donorReply = bloodAsk
    ? ((s.timeline.find((e) => e.kind === "blood_donor_reply" && e.data.askAt === new Date(bloodAsk.at).toISOString())?.data.answer as "coming" | "none" | undefined) ?? null)
    : null;
  // A hospital desk looked at the case and set its level or type (newest change).
  const deskChange = [...s.timeline].reverse().find((e) => e.kind === "desk_changed");
  // A partial match: no hospital nearby has everything, so 999 comes first while we still ask.
  const partial = s.match === "partial" && s.status === "asking";

  return (
    <div className="flex flex-col gap-3" aria-live="polite">
      <div className="flex items-center gap-2">
        <h1 className="flex-1 text-[33px] font-bold leading-tight">{t(lang, "status.title")}</h1>
        {/* Live only while the case is open: once it is cancelled or closed there is nothing live to show. */}
        {closed ? null : (
          <span className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${online ? "bg-white/80 text-ink-2" : "bg-amber-soft text-amber"}`}>
            <span className={`h-2 w-2 rounded-full ${online ? "bg-wine" : "bg-amber"}`} />
            {online ? t(lang, "status.live") : t(lang, "common.reconnecting")}
          </span>
        )}
      </div>
      <p className="text-sm text-ink-2">{pick(lang, TYPE_NAME[s.type])}{s.bloodGroup ? ` · ${s.bloodGroup === "unknown" ? t(lang, "blood.unknown") : s.bloodGroup}` : ""}</p>

      {s.bloodGroupAsk && s.bloodGroupAsk.at !== groupSent?.ask ? (
        <GroupAsk lang={lang} code={code} ask={s.bloodGroupAsk} now={serverNow} onSent={(group) => setGroupSent({ group, ask: s.bloodGroupAsk!.at })} />
      ) : groupSent && !closed ? (
        <Note>{t(lang, "groupAsk.sent", { group: groupSent.group === "unknown" ? t(lang, "blood.unknown") : groupSent.group })}</Note>
      ) : null}

      {deskChange ? <p className="text-sm text-ink">{t(lang, "status.deskChanged", { level: t(lang, `level.${s.level}` as TextKey) })}</p> : null}

      {s.status === "cancelled" ? <Note>{t(lang, "cancel.done")}</Note> : null}

      {s.notice ? (
        <Call999 lang={lang} title={s.notice.title[lang]} body={s.notice.body[lang]} />
      ) : partial ? (
        <Call999 lang={lang} title={t(lang, "status.partial.title")} body={t(lang, "status.partial.body")} />
      ) : null}

      {s.nearestEr && (s.notice || partial) ? (
        <section className="flex flex-col gap-2">
          <h2 className="px-1 font-semibold">{t(lang, "status.nearestEr")}</h2>
          <HospitalCard lang={lang} h={s.nearestEr.hospital} km={s.nearestEr.km} tMin={s.nearestEr.tMin} now={serverNow} />
        </section>
      ) : null}

      {s.status === "asking" ? (
        <section className="glass flex flex-col gap-2 p-4">
          <p className="text-xl font-bold">{t(lang, "status.asking")}</p>
          <p className="text-sm text-ink-2">{t(lang, "status.round", { round: s.round, max: s.maxRounds })}</p>
          {s.roundDeadline ? (
            <p className="flex items-baseline gap-2">
              <span className="text-sm text-ink-2">{t(lang, "status.answerWithin")}</span>
              <span className="text-2xl font-bold tabular-nums text-wine">{clock(lang, new Date(s.roundDeadline).getTime() - serverNow)}</span>
            </p>
          ) : null}
          {s.roundSeconds < 60 ? <p className="text-xs text-ink-2">{t(lang, "status.demoTimers")}</p> : null}
          {lastForward ? (
            <Note>{t(lang, "status.forwarded", { hospital: hName(lastForward.hospital), reason: forwardReasonText(lang, lastForward.redirectReason) })}</Note>
          ) : null}
        </section>
      ) : null}

      {s.accepted && (s.status === "accepted" || s.status === "hold_expired") ? (
        <section className="glass flex flex-col gap-2 border-2 border-wine p-4">
          {s.status === "accepted" ? (
            <p className="self-start rounded-full border border-ok/30 bg-ok-soft px-3 py-1 text-xl font-bold text-ok">{t(lang, "status.accepted")}</p>
          ) : (
            <p className="text-xl font-bold text-wine">{t(lang, "status.acceptedEarlier")}</p>
          )}
          <p>{t(lang, "status.acceptedAt", { hospital: hName(s.accepted.hospital) })}</p>
          {s.accepted.doctorName ? <p className="font-semibold">{t(lang, "status.doctorWillSee", { doctor: s.accepted.doctorName })}</p> : null}
          {s.status === "accepted" ? <p className="text-lg font-semibold">{t(lang, "status.goNow", { hospital: hName(s.accepted.hospital) })}</p> : null}
          {s.status === "accepted" && s.accepted.holdUntil ? (
            <p className="flex items-baseline gap-2">
              <span className="text-sm text-ink-2">{t(lang, "status.holdUntil")}</span>
              <span className="text-2xl font-bold tabular-nums text-wine">{clock(lang, new Date(s.accepted.holdUntil).getTime() - serverNow)}</span>
            </p>
          ) : null}
          {s.accepted.unit && UNIT[s.accepted.unit] ? <p className="text-sm text-ink-2">{pick(lang, UNIT[s.accepted.unit])}</p> : null}
          {(() => {
            const setPlace = typeof s.lat === "number" && typeof s.lng === "number" ? { lat: s.lat, lng: s.lng } : null;
            const h = s.accepted.hospital;
            // The demo ambulance: only while the bed is held, once the route is known (or known to be missing).
            const way: [number, number][] | null = route?.points ?? (setPlace ? [[setPlace.lat, setPlace.lng], [h.lat, h.lng]] : null);
            const amb =
              s.status === "accepted" && roadKnown && way
                ? ambulanceAt(way, new Date(s.accepted.acceptedAt).getTime(), serverNow, demoTripMs(route?.minutes ?? null))
                : null;
            return (
              <>
                <StatusMap
                  patient={s.live ? { lat: s.live.lat, lng: s.live.lng } : setPlace}
                  live={!!s.live}
                  hospital={h}
                  road={route?.points ?? null}
                  ambulance={amb ? amb.point : null}
                  credit={t(lang, "common.mapCredit")}
                  label={t(lang, s.live ? "status.mapLegendLive" : "status.mapLegend", { hospital: hName(h) })}
                />
                <p className="text-xs text-ink-2">{t(lang, s.live ? "status.mapLegendLive" : "status.mapLegend", { hospital: hName(h) })}</p>
                {roadKnown ? (
                  <p className="text-xs text-ink-2">
                    {route
                      ? t(lang, "road.line", { km: t(lang, "common.km", { n: route.km }), time: t(lang, "common.min", { n: route.minutes }) })
                      : t(lang, "road.none")}
                  </p>
                ) : null}
                {amb ? (
                  <div className="tile flex items-start gap-2.5 border border-dashed border-line p-3" role="status">
                    <span className="mt-0.5 shrink-0 rounded-md border border-line bg-white px-1.5 text-[11px] font-bold tracking-wide text-ink-2">{t(lang, "amb.tag")}</span>
                    <span className="flex-1 text-sm">
                      <span className="block font-semibold">
                        {amb.done ? t(lang, "amb.done") : t(lang, "amb.left", { time: clock(lang, amb.leftMs) })}
                      </span>
                      <span className="block text-ink-2">{t(lang, "amb.note", { max: DEMO_TRIP_MAX_MS / 60_000 })}</span>
                    </span>
                  </div>
                ) : null}
              </>
            );
          })()}
          {shareLive && s.status === "accepted" ? (
            <div className="tile flex items-start gap-2.5 p-3">
              <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-ok" aria-hidden />
              <span className="flex-1">
                <span className="block font-semibold">{t(lang, "live.sharing", { hospital: hName(s.accepted.hospital) })}</span>
                <span className="block text-sm text-ink-2">{t(lang, "live.until")}</span>
              </span>
              <button type="button" onClick={onStopLive} className="min-h-11 shrink-0 px-1 font-semibold text-wine">
                {t(lang, "live.stop")}
              </button>
            </div>
          ) : null}
          <HospitalCard lang={lang} h={s.accepted.hospital} km={acceptedAsk?.km} tMin={acceptedAsk?.tMin} blood={s.accepted.blood} now={serverNow} />
        </section>
      ) : null}

      {bloodAsk && s.accepted ? (
        <div className="flex flex-col">
          <Note tone="amber">{t(lang, "status.bloodAsk", { hospital: hName(s.accepted.hospital), n: Number(bloodAsk.data.bags), group: String(bloodAsk.data.group) })}</Note>
          <DonorAnswer key={bloodAsk.at} lang={lang} code={code} reply={donorReply} />
        </div>
      ) : null}

      {s.status === "arrived" && s.accepted ? (
        <section className="glass p-4">
          <p className="text-xl font-bold text-wine">{t(lang, "status.arrived", { hospital: hName(s.accepted.hospital) })}</p>
        </section>
      ) : null}


      {/* While you wait: above the hospitals asked, and only while the case is open. */}
      {aidCard ? (
        <FirstAidBox lang={lang} card={aidCard} />
      ) : s.status === "asking" || s.status === "accepted" ? (
        <section className="glass p-4">
          <p className="font-semibold">{t(lang, "status.tip")}</p>
          <p className="text-[15px] text-ink">{pick(lang, s.type === "injury" && !s.bleeding ? TIP_INJURY_NO_BLEEDING : TIPS[s.type])}</p>
        </section>
      ) : null}

      {rounds.length ? (
        <section className="flex flex-col gap-2">
          <h2 className="px-1 font-semibold">{t(lang, "status.hospitals")}</h2>
          {rounds.map(([round, qs]) => (
            <div key={round} className="flex flex-col gap-2">
              {/* While asking, the card above already names the current round. */}
              {s.status === "asking" && round === s.round ? null : (
                <p className="px-1 text-xs text-ink-2">{t(lang, "status.round", { round, max: s.maxRounds })}</p>
              )}
              {qs.map((q) => (
                <HospitalCard key={q.hospital.id} lang={lang} h={q.hospital} km={q.km} tMin={q.tMin} blood={q.status === "waiting" ? q.blood : null} now={serverNow} reason={q.reason}>
                  <p className={`text-sm font-semibold ${q.status === "accepted" ? "text-wine" : "text-ink-2"}`}>
                    {q.status === "redirected"
                      ? t(lang, "status.req.redirected", { reason: forwardReasonText(lang, q.redirectReason) })
                      : t(lang, `status.req.${q.status}` as TextKey)}
                  </p>
                  {q.missing.length ? (
                    <p className="text-sm text-amber">{t(lang, "status.lacks", { items: q.missing.map((m) => missingText(lang, m)).join(", ") })}</p>
                  ) : null}
                </HospitalCard>
              ))}
            </div>
          ))}
        </section>
      ) : null}

      {s.status === "asking" || s.status === "accepted" ? (
        <CancelBox lang={lang} code={code} accepted={s.status === "accepted"} onDone={() => getStatus(code).then(setS, () => undefined)} />
      ) : null}


      {/* Danger signs: one small line at the bottom (the 999 button is always in the bar). */}
      {s.status === "accepted" && s.level === "red" ? (
        <p className="px-1 text-sm font-semibold text-danger">{t(lang, "status.redAccepted")}</p>
      ) : s.red && s.status === "asking" && !s.notice ? (
        <p className="px-1 text-sm font-semibold text-danger">{t(lang, "status.red")}</p>
      ) : null}
    </div>
  );
}
