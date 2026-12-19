"use client";
// Obhoy Help, the mentor's flow (CLAUDE.md "Help flow"):
//   1. tap a tile, or type / speak
//   2. what we think + danger questions (+ blood chips after a bleeding yes)
//   3. phone and place together            (location is asked for here)
//   4. send, then live status
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { ApiError, assess, cancelCase, countCalm, getAreas, sendCase, type Area, type Assessment, type FamilyStatus } from "./api";
import { Note, Shell, type CaseTone } from "./Shell";
import { StatusView } from "./StatusView";
import { StepCalm } from "./StepCalm";
import { StepCheck, caseTone } from "./StepCheck";
import { StepWhat } from "./StepWhat";
import { StepWhere, type Place } from "./StepWhere";
import { TYPE_NAME, asciiDigits, t, type EmergencyType, type Lang } from "./texts";

/** The answer to the right-now question, kept with the danger answers (backend DANGER_NOW). */
const NOW_KEY = "words.now";

const PHONE_RE = /^(01[3-9]\d{8}|0100\d{7})$/;
const NEAR_AREA_KM = 8;
const KEY = { lang: "obhoy.lang", phone: "obhoy.phone", case: "obhoy.case" };
/** A sent case is remembered on the phone for 6 hours, or until it is closed. */
const KEEP_CASE_MS = 6 * 60 * 60 * 1000;

function km(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const r = (d: number) => (d * Math.PI) / 180;
  const x = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(x)));
}

const cleanPhone = (s: string) => asciiDigits(s).replace(/[\s-]/g, "").replace(/^\+?880/, "0");
const readStore = (k: string) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const writeStore = (k: string, v: string | null) => {
  try {
    if (v === null) localStorage.removeItem(k);
    else localStorage.setItem(k, v);
  } catch {
    /* private mode: nothing to remember */
  }
};

const noSubscribe = () => () => {};

/** The Help app reads the phone's storage, GPS and URL, so it only runs in the browser. */
export function HelpApp() {
  const inBrowser = useSyncExternalStore(noSubscribe, () => true, () => false);
  return inBrowser ? <HelpFlow /> : <p className="py-20 text-center text-2xl font-bold text-wine">Obhoy</p>;
}

/** Whether this phone shares its live location for the kept case (it allowed GPS and didn't press Stop). */
function keptLive(): boolean {
  try {
    const kept = JSON.parse(readStore(KEY.case) ?? "null") as { live?: unknown } | null;
    return kept?.live === true;
  } catch {
    return false;
  }
}
function setKeptLive(live: boolean) {
  try {
    const kept = JSON.parse(readStore(KEY.case) ?? "null") as Record<string, unknown> | null;
    if (kept) writeStore(KEY.case, JSON.stringify({ ...kept, live }));
  } catch {
    /* nothing kept */
  }
}

/** A case left open on this phone: from the link (#case=...), or from a send in the last 6 hours. */
function openCase(): string | null {
  if (typeof window === "undefined") return null;
  const fromLink = /(?:^|[#&])case=([A-Za-z0-9_-]{16})/.exec(window.location.hash)?.[1];
  if (fromLink) return fromLink;
  try {
    const kept = JSON.parse(readStore(KEY.case) ?? "null") as { code?: unknown; at?: unknown } | null;
    if (kept && typeof kept.code === "string" && typeof kept.at === "number" && Date.now() - kept.at < KEEP_CASE_MS) return kept.code;
  } catch {
    /* an old or broken entry: forget it below */
  }
  writeStore(KEY.case, null);
  return null;
}
const forgetCase = () => writeStore(KEY.case, null);

/**
 * The flow before Send, kept for this tab only (sessionStorage), so a reload on
 * step 2 or 3 doesn't throw away the type, the words and the answers.
 */
type Draft = {
  step: 1 | 2 | 3;
  type: EmergencyType | null;
  text: string;
  answers: Record<string, boolean>;
  blood: string | null;
  askedForHospital: boolean;
  /** One random id per Send: tapping Send again (the first answer was lost, or after a reload) gets the same case back. */
  sendId: string;
};
const DRAFT_KEY = "obhoy.draft";
const SEND_ID_RE = /^[A-Za-z0-9_-]{8,64}$/;
function newSendId(): string {
  const b = new Uint8Array(12);
  crypto.getRandomValues(b);
  return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function readDraft(): Draft | null {
  try {
    const d = JSON.parse(sessionStorage.getItem(DRAFT_KEY) ?? "null") as Partial<Draft> | null;
    if (!d || ![1, 2, 3].includes(d.step as number)) return null;
    const type = typeof d.type === "string" && d.type in TYPE_NAME ? (d.type as EmergencyType) : null;
    const text = typeof d.text === "string" ? d.text.slice(0, 2000) : "";
    // Step 2 and 3 need a type or words; without them start again.
    const step = type || text.trim() ? (d.step as 1 | 2 | 3) : 1;
    const answers = Object.fromEntries(Object.entries(d.answers ?? {}).filter(([, v]) => typeof v === "boolean")) as Record<string, boolean>;
    const sendId = typeof d.sendId === "string" && SEND_ID_RE.test(d.sendId) ? d.sendId : newSendId();
    return { step, type, text, answers, blood: typeof d.blood === "string" ? d.blood : null, askedForHospital: d.askedForHospital === true, sendId };
  } catch {
    return null;
  }
}
function writeDraft(d: Draft | null) {
  try {
    if (d) sessionStorage.setItem(DRAFT_KEY, JSON.stringify(d));
    else sessionStorage.removeItem(DRAFT_KEY);
  } catch {
    /* private mode: nothing to remember */
  }
}
/**
 * "Report another emergency" while a request is still running: it cancels that
 * request first, so the desks are never left with a case nobody follows.
 */
function NewRequestBox({ lang, code, accepted, onDone, onKeep }: { lang: Lang; code: string; accepted: boolean; onDone: () => void; onKeep: () => void }) {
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
      // Already closed (accepted elsewhere, arrived, ran out): nothing left to cancel.
      if (e instanceof ApiError && e.body.reason === "closed") onDone();
      else setProblem((e instanceof ApiError && e.messageIn(lang)) || t(lang, "common.error"));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="glass mb-3 flex flex-col gap-2 border-2 border-wine p-4" role="alertdialog" aria-label={t(lang, "new.sure")}>
      <p className="text-lg font-bold">{t(lang, "new.sure")}</p>
      <p className="text-[15px] text-ink">{t(lang, accepted ? "cancel.accepted" : "new.asking")}</p>
      <div className="flex gap-2">
        <button type="button" onClick={onKeep} className="h-12 flex-1 rounded-full bg-wine font-semibold text-white">
          {t(lang, "cancel.no")}
        </button>
        <button type="button" disabled={busy} aria-busy={busy} onClick={go} className="h-12 flex-1 rounded-full border-2 border-wine bg-white font-semibold text-wine disabled:opacity-60">
          {t(lang, "new.yes")}
        </button>
      </div>
      {problem ? <Note tone="amber">{problem}</Note> : null}
    </section>
  );
}

const hasGps = () => typeof navigator !== "undefined" && "geolocation" in navigator;

function HelpFlow() {
  const [lang, setLangState] = useState<Lang>(() => (readStore(KEY.lang) === "en" ? "en" : "bn"));
  const [code, setCode] = useState<string | null>(openCase);
  /** Read once: the flow a reload interrupted (never with a sent case open). */
  const [draft] = useState(() => (code ? null : readDraft()));
  const [step, setStep] = useState<1 | 2 | 3 | 4>(() => (code ? 4 : (draft?.step ?? 1)));
  const [type, setTypeState] = useState<EmergencyType | null>(draft?.type ?? null);
  const [text, setText] = useState(draft?.text ?? "");
  /** The assessment and the input it was made for, so a stale one is never used. */
  const [assessed, setAssessed] = useState<{ key: string; aiKey: string; a: Assessment } | null>(null);
  const [assessFailed, setAssessFailed] = useState<string | null>(null);
  const [answers, setAnswers] = useState<Record<string, boolean>>(draft?.answers ?? {});
  const [blood, setBlood] = useState<string | null>(draft?.blood ?? null);
  const [sendId, setSendId] = useState(() => draft?.sendId ?? newSendId());
  const [phone, setPhone] = useState(() => readStore(KEY.phone) ?? "");
  // Location is asked for on Phone and place (step 3), never on the start screen.
  const [place, setPlace] = useState<Place>(() => (hasGps() ? { state: "ask" } : { state: "failed" }));
  const [areas, setAreas] = useState<Area[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const [phoneProblem, setPhoneProblem] = useState(false);
  const [sending, setSending] = useState(false);
  /** The "This may not be an emergency" screen is open (a calm case, after step 2). */
  const [calmView, setCalmView] = useState(false);
  /** The family saw that screen and chose a hospital anyway: the desk is told. */
  const [askedForHospital, setAskedForHospital] = useState(draft?.askedForHospital ?? false);
  /** Calm choices already counted for Radar, so a second tap isn't counted twice (a ref: two quick taps share one render). */
  const counted = useRef(new Set<string>());
  /** The sent case's status, so the start screen can say it is still running after Back. */
  const [caseStatus, setCaseStatus] = useState<FamilyStatus["status"] | null>(null);
  /** Live location for the sent case: on when the family allowed GPS (the place came from it). */
  const [shareLive, setShareLive] = useState(keptLive);
  const [statusColour, setStatusColour] = useState<CaseTone | null>(null);
  /** "Report another emergency" was pressed while the request is still running: asking to cancel it first. */
  const [confirmNew, setConfirmNew] = useState(false);
  const onStatus = useCallback((s: FamilyStatus["status"], tone: CaseTone | null) => {
    setCaseStatus(s);
    setStatusColour(tone);
  }, []);

  useEffect(() => {
    getAreas().then(setAreas, () => setAreas([]));
  }, []);

  // GPS, after the family taps "Allow location" (or the phone already allows it).
  const askGps = useCallback(() => {
    if (!hasGps()) return setPlace({ state: "failed" });
    setPlace((cur) => (cur.state === "ok" ? cur : { state: "waiting" }));
    navigator.geolocation.getCurrentPosition(
      (p) => setPlace((cur) => (cur.state === "ok" && cur.source !== "gps" ? cur : { state: "ok", lat: p.coords.latitude, lng: p.coords.longitude, source: "gps" })),
      () => setPlace((cur) => (cur.state === "ok" ? cur : { state: "failed" })),
      { enableHighAccuracy: true, timeout: 20_000, maximumAge: 60_000 },
    );
  }, []);

  // On Phone and place: if the phone already allows location, use it at once; if it
  // already refused, say so; otherwise the "Allow your location?" sheet asks first.
  const placeAsk = place.state === "ask";
  useEffect(() => {
    if (step !== 3 || !placeAsk) return;
    let live = true;
    const perms = typeof navigator !== "undefined" ? navigator.permissions : undefined;
    perms
      ?.query({ name: "geolocation" as PermissionName })
      .then((p) => {
        if (!live) return;
        if (p.state === "granted") askGps();
        else if (p.state === "denied") setPlace((cur) => (cur.state === "ask" ? { state: "failed" } : cur));
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [step, placeAsk, askGps]);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  // Keep the flow before Send for a reload; a sent case has its own key (KEY.case).
  useEffect(() => {
    if (code || step === 4) return;
    const empty = step === 1 && !type && !text && Object.keys(answers).length === 0;
    writeDraft(empty ? null : { step, type, text, answers, blood, askedForHospital, sendId });
  }, [code, step, type, text, answers, blood, askedForHospital, sendId]);

  // Each screen opens at its top, not where the last one was scrolled to.
  const screen = `${step}-${calmView}`;
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [screen]);

  // The phone's back button goes one step back, as the arrow does: each screen is
  // its own history entry ({obhoy: "2-false", n: depth}). A screen reached by the
  // back button itself (popstate) adds no new entry.
  const fromPop = useRef(false);
  const shown = useRef(screen);
  useEffect(() => {
    shown.current = screen;
    if (fromPop.current) {
      fromPop.current = false;
      return;
    }
    const st = window.history.state as { obhoy?: string; n?: number } | null;
    if (st?.obhoy === screen) return;
    const url = window.location.pathname + window.location.search + window.location.hash;
    if (!st?.obhoy) window.history.replaceState({ ...(st ?? {}), obhoy: screen, n: 0 }, "", url);
    else window.history.pushState({ obhoy: screen, n: (st.n ?? 0) + 1 }, "", url);
  }, [screen]);
  useEffect(() => {
    const onPop = (e: PopStateEvent) => {
      const key = (e.state as { obhoy?: string } | null)?.obhoy;
      if (!key) return;
      const [s, calm] = key.split("-");
      const to = Number(s) as 1 | 2 | 3 | 4;
      const target = code && to < 4 ? "1-false" : key;
      // Only a screen change runs the effect above, which clears this again.
      fromPop.current = target !== shown.current;
      if (code && to < 4) {
        // The request is already sent: going back never reopens its form, only
        // the start screen with the "still running" note.
        setTypeState(null);
        setText("");
        setAnswers({});
        setBlood(null);
        setAssessed(null);
        setProblem(null);
        setCalmView(false);
        setAskedForHospital(false);
        counted.current.clear();
        writeDraft(null);
        setStep(1);
        return;
      }
      setCalmView(calm === "true");
      setStep(to);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [code]);
  /** The back arrow: one history entry back when this flow made one, else straight to `prev`. */
  const back = (prev: () => void) => () => {
    const st = window.history.state as { obhoy?: string; n?: number } | null;
    if (st?.obhoy && (st.n ?? 0) > 0) window.history.back();
    else prev();
  };

  const setLang = (l: Lang) => {
    setLangState(l);
    writeStore(KEY.lang, l);
  };

  // New words may hold another danger: ask the right-now question again.
  const forgetNow = () =>
    setAnswers((cur) => {
      if (!(NOW_KEY in cur)) return cur;
      const rest = { ...cur };
      delete rest[NOW_KEY];
      return rest;
    });
  // Another emergency: the calm screen is offered again and counted afresh.
  const forgetCalm = () => {
    setCalmView(false);
    setAskedForHospital(false);
    counted.current.clear();
  };
  const setType = (k: EmergencyType | null) => {
    setTypeState(k);
    forgetCalm();
    setAnswers({});
    setBlood(null);
    setProblem(null);
  };

  // Screen 2 asks the backend: the type, its questions, the level and why.
  // The backend reads the words with the AI (one call per text, cached) and adds it as `a.ai`.
  // Red never waits: a case already red without the AI comes back at once with
  // `aiPending`; one more ask waits for the AI, then the screen asks again and
  // the AI's line fills in.
  const aiKey = JSON.stringify({ type, text: text.trim(), lang });
  const [aiReady, setAiReady] = useState<string | null>(null);
  const assessKey = JSON.stringify({ type, text: text.trim(), answers, lang, aiReady: aiReady === aiKey });
  // Step 3 asks too when it has no answer for this input: after a reload on step 3
  // the draft keeps the answers but not the assessment, and Send needs it.
  const needAssess = step === 2 || (step === 3 && assessed?.key !== assessKey);
  useEffect(() => {
    if (!needAssess) return;
    let current = true;
    const input = JSON.parse(assessKey) as { type: EmergencyType | null; text: string; answers: Record<string, boolean>; lang: Lang };
    const forAi = JSON.stringify({ type: input.type, text: input.text, lang: input.lang });
    assess({ type: input.type ?? undefined, text: input.text || undefined, lang: input.lang, danger: input.answers, redFirst: true }).then(
      (a) => {
        if (!current) return;
        setAssessed({ key: assessKey, aiKey: forAi, a });
        setAssessFailed(null);
      },
      () => current && setAssessFailed(assessKey),
    );
    return () => {
      current = false;
    };
  }, [needAssess, assessKey]);
  const a = assessed?.a ?? null;
  const assessing = assessed?.key !== assessKey && assessFailed !== assessKey;

  const aiPendingFor = assessed?.a.aiPending ? assessed.aiKey : null;
  useEffect(() => {
    if (step !== 2 || !aiPendingFor) return;
    const input = JSON.parse(aiPendingFor) as { type: EmergencyType | null; text: string; lang: Lang };
    const done = () => setAiReady(aiPendingFor);
    assess({ type: input.type ?? undefined, text: input.text, lang: input.lang }).then(done, done);
  }, [step, aiPendingFor]);

  const nearArea = useMemo(() => {
    if (place.state !== "ok" || !areas.length) return null;
    if (place.source === "area") return areas.find((x) => x.id === place.areaId) ?? null;
    const best = [...areas].sort((x, y) => km(place, x) - km(place, y))[0]!;
    return km(place, best) <= NEAR_AREA_KM ? best : null;
  }, [place, areas]);

  function next1() {
    if (!type && !text.trim()) return setProblem(t(lang, "help.need.type"));
    if (type === "other" && !text.trim()) return setProblem(t(lang, "help.need.other"));
    setProblem(null);
    setAssessed(null);
    setStep(2);
  }

  function next2() {
    if (!a || assessing) return;
    const answeredAll = a.questions.every((q) => typeof answers[q.id] === "boolean");
    // A red case never waits for the rest of the questions.
    if (!a.red && !answeredAll) return setProblem(t(lang, "danger.need"));
    if (a.bleeding && !blood) return setProblem(t(lang, "blood.need"));
    setProblem(null);
    // A calm case first hears about 16263 and the clinic (backend/src/lib/calm.ts).
    if (a.calm && !askedForHospital) return setCalmView(true);
    setStep(3);
  }

  function countChoice(choice: "helpline" | "clinic") {
    if (!a || counted.current.has(choice)) return;
    counted.current.add(choice);
    const where =
      place.state !== "ok" ? {} : place.source === "area" ? { areaId: place.areaId } : { lat: place.lat, lng: place.lng, areaId: nearArea?.id };
    // Only a count for Radar: it never holds the family up, and a failure is fine.
    countCalm({ choice, type: a.type, lang, ...where }).catch(() => undefined);
  }

  // A fast double tap must not send twice: the button only disables after the next render.
  const sendingNow = useRef(false);
  async function send() {
    if (sendingNow.current) return;
    sendingNow.current = true;
    try {
      await sendOnce();
    } finally {
      sendingNow.current = false;
    }
  }

  async function sendOnce() {
    // Still reading the answers again after a reload: Send waits. If that failed, step 2 asks again.
    if (!a) return assessFailed === assessKey ? setStep(2) : undefined;
    const p = cleanPhone(phone);
    if (!PHONE_RE.test(p)) {
      setPhoneProblem(true);
      return setProblem(null);
    }
    setPhoneProblem(false);
    if (place.state !== "ok") return setProblem(t(lang, "where.need.place"));
    setProblem(null);
    setSending(true);
    try {
      const out = await sendCase({
        type: a.type,
        lang,
        danger: answers,
        bloodGroup: a.bleeding ? (blood ?? "unknown") : undefined,
        freeText: text.trim() || undefined,
        lat: place.lat,
        lng: place.lng,
        areaId: place.source === "area" ? place.areaId : nearArea?.id,
        phone: p,
        consent: true,
        tile: type ?? undefined,
        // Only when the case is still calm: new answers may have changed it.
        askedForHospital: askedForHospital && a.calm ? true : undefined,
        sendId,
      });
      writeStore(KEY.phone, p);
      writeDraft(null);
      setSendId(newSendId()); // the next report is a new Send
      // Live location only if the family allowed GPS and kept its point (not a pin they moved, or an area).
      const live = place.source === "gps";
      writeStore(KEY.case, JSON.stringify({ code: out.code, at: Date.now(), live }));
      setShareLive(live);
      window.history.replaceState(window.history.state, "", `#case=${out.code}`);
      setCaseStatus(null);
      setStatusColour(null);
      setCode(out.code);
      setStep(4);
    } catch (e) {
      setProblem((e instanceof ApiError && e.messageIn(lang)) || t(lang, "common.error"));
    } finally {
      setSending(false);
    }
  }

  /** An empty start screen: no tile, words or answers left from the request already sent. */
  function clearForm() {
    setTypeState(null);
    setText("");
    setAnswers({});
    setBlood(null);
    setAssessed(null);
    setProblem(null);
    forgetCalm();
    writeDraft(null);
  }

  function startOver() {
    forgetCase();
    window.history.replaceState(window.history.state, "", window.location.pathname);
    setCode(null);
    setCaseStatus(null);
    setStatusColour(null);
    setConfirmNew(false);
    setShareLive(false);
    clearForm();
    setStep(1);
  }

  /** The sent request is still asking hospitals or holding a bed (or its status hasn't loaded yet). */
  const running = !!code && (caseStatus === null || caseStatus === "asking" || caseStatus === "accepted");
  // A new emergency while one is running: cancel that one first (asked on a card), else start at once.
  function newRequest() {
    if (!running) return startOver();
    setConfirmNew(true);
    window.scrollTo(0, 0);
  }
  const newBox =
    confirmNew && code && running ? (
      <NewRequestBox lang={lang} code={code} accepted={caseStatus === "accepted"} onDone={startOver} onKeep={() => setConfirmNew(false)} />
    ) : null;

  const shell = { lang, setLang };

  if (step === 4 && code) {
    return (
      // Going back keeps the request running: the start screen says so and leads back here.
      <Shell
        {...shell}
        step={4}
        tone={statusColour}
        // No back arrow once the request is sent: the phone's back button shows the
        // start screen with the "still running" note, and the form stays closed.
        action={{ label: t(lang, "status.newRequest"), onClick: newRequest }}
      >
        {newBox}
        <StatusView
          lang={lang}
          code={code}
          onClosed={forgetCase}
          onStatus={onStatus}
          shareLive={shareLive}
          onStopLive={() => {
            setShareLive(false);
            setKeptLive(false);
          }}
        />
      </Shell>
    );
  }

  if (step === 3) {
    return (
      <Shell {...shell} step={3} tone={a ? caseTone(a) : null} onBack={back(() => setStep(2))} action={{ label: sending ? t(lang, "where.sending") : a || assessFailed === assessKey ? t(lang, "where.send") : "…", onClick: send, busy: sending || (!a && assessFailed !== assessKey) }}>
        <StepWhere
          lang={lang}
          phone={phone}
          setPhone={(s) => {
            setPhone(s);
            setPhoneProblem(false);
          }}
          phoneProblem={phoneProblem}
          place={place}
          setPlace={setPlace}
          onAllow={askGps}
          areas={areas}
          nearArea={nearArea}
          problem={problem}
        />
      </Shell>
    );
  }

  if (step === 2 && calmView && a?.calm) {
    return (
      <Shell
        {...shell}
        step={2}
        tone="green"
        onBack={back(() => setCalmView(false))}
        action={{
          label: t(lang, "calm.hospital"),
          onClick: () => {
            setAskedForHospital(true);
            setCalmView(false);
            setStep(3);
          },
        }}
      >
        <StepCalm lang={lang} a={a} onChoice={countChoice} />
      </Shell>
    );
  }

  if (step === 2) {
    return (
      <Shell {...shell} step={2} tone={a && !assessing ? caseTone(a) : null} onBack={back(() => setStep(1))} action={{ label: t(lang, "common.next"), onClick: next2, disabled: !a || assessing }}>
        {a && (assessed?.key === assessKey || !assessFailed) ? (
          <StepCheck
            lang={lang}
            a={a}
            answers={answers}
            setAnswer={(id, v) => {
              setAnswers((cur) => ({ ...cur, [id]: v }));
              setProblem(null);
            }}
            now={answers[NOW_KEY]}
            setNow={(v) => {
              setAnswers((cur) => ({ ...cur, [NOW_KEY]: v }));
              setProblem(null);
            }}
            setAllNo={() => {
              // Keeps the right-now answer: it isn't one of the type's questions.
              setAnswers((cur) => ({ ...Object.fromEntries(a.questions.map((q) => [q.id, false])), ...(NOW_KEY in cur ? { [NOW_KEY]: cur[NOW_KEY]! } : {}) }));
              setBlood(null);
              setProblem(null);
            }}
            blood={blood}
            setBlood={(b) => {
              setBlood(b);
              setProblem(null);
            }}
            onChangeType={() => setStep(1)}
            problem={problem}
          />
        ) : (
          <p className="py-10 text-center text-ink-2">{assessFailed === assessKey ? t(lang, "common.error") : t(lang, text.trim() ? "check.reading" : "check.loading")}</p>
        )}
      </Shell>
    );
  }

  return (
    <Shell
      {...shell}
      step={1}
      page="start"
      // While a request is running, the form stays closed: the pill leads back to it, and a
      // new emergency cancels it first, so one family never has two cases ringing the desks.
      action={running ? { label: t(lang, "back.open"), onClick: () => setStep(4) } : { label: t(lang, "common.next"), onClick: next1 }}
    >
      {running ? (
        <>
          {newBox}
          <Note>
            <span className="block">{t(lang, caseStatus === "accepted" ? "back.accepted" : "back.asking")}</span>
            {confirmNew ? null : (
              <button type="button" onClick={newRequest} className="mt-2 h-11 rounded-full border-2 border-wine bg-white px-4 font-semibold text-wine">
                {t(lang, "status.newRequest")}
              </button>
            )}
          </Note>
        </>
      ) : (
        <StepWhat
          lang={lang}
          type={type}
          setType={setType}
          text={text}
          setText={(s) => {
            setText(s);
            forgetNow();
            forgetCalm();
            setProblem(null);
          }}
          addText={(s) => {
            setText((cur) => (cur.trim() ? `${cur.trim()} ${s}` : s));
            forgetNow();
            forgetCalm();
            setProblem(null);
          }}
          problem={problem}
        />
      )}
    </Shell>
  );
}
