"use client";
// Obhoy Triage: the hospital emergency desk. A live list of this hospital's
// requests, red first, with a bell (Socket.io) and a sound for new ones; the
// chosen case on the right (on a phone, full screen with a back button).
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { io } from "socket.io-client";
import { SOCKET_URL } from "@/help/api";
import type { Lang } from "@/help/texts";
import * as api from "./api";
import { CaseDetail, CaseRow, isComing, isWaiting, type Actions } from "./CaseView";
import { SignIn } from "./SignIn";
import { tt, type TriageKey } from "./texts";

const POLL_MS = 20_000;

/**
 * How far the server's clock is ahead of this browser's (ms). Falls back to 0
 * when the answer has no valid serverTime (e.g. an older server), so a missing
 * field can never turn every time on the desk into NaN.
 */
function clockOffset(serverTime: unknown): number {
  const t = typeof serverTime === "string" ? Date.parse(serverTime) : NaN;
  return Number.isFinite(t) ? t - Date.now() : 0;
}
const LEVEL_RANK = { red: 0, amber: 1, green: 2 } as const;

/** A short two-tone chime for a new request (no sound file needed). */
function chime() {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    [880, 660].forEach((hz, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = hz;
      o.connect(g);
      g.connect(ctx.destination);
      const t0 = ctx.currentTime + i * 0.22;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.25, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.2);
      o.start(t0);
      o.stop(t0 + 0.21);
    });
    setTimeout(() => void ctx.close(), 800);
  } catch {
    // No sound on this browser; the bell still counts.
  }
}

function BellIcon() {
  return (
    <svg viewBox="0 0 24 24" width={24} height={24} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15L6 16Z" />
      <path d="M10 20a2 2 0 0 0 4 0" />
    </svg>
  );
}

const readStore = (k: string) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const noSubscribe = () => () => {};

/** The desk keeps its sign-in, language and sound setting in the browser, so it only runs there. */
export function TriageApp() {
  const inBrowser = useSyncExternalStore(noSubscribe, () => true, () => false);
  return inBrowser ? <Desk /> : <p className="py-20 text-center text-2xl font-bold text-wine">Obhoy Triage</p>;
}

function Desk() {
  const [lang, setLangState] = useState<Lang>(() => (readStore("obhoy.triage.lang") === "bn" ? "bn" : "en"));
  const [session, setSession] = useState<api.Session | null>(() => api.loadSession());
  const [me, setMe] = useState<api.Me | null>(null);
  const [requests, setRequests] = useState<api.DeskRequest[]>([]);
  const [unread, setUnread] = useState(0);
  const [offset, setOffset] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [online, setOnline] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [sound, setSound] = useState(() => readStore("obhoy.triage.sound") !== "off");
  const [toast, setToast] = useState<string | null>(null);
  const [signInNote, setSignInNote] = useState<string | null>(null);
  const soundRef = useRef(sound);
  useEffect(() => {
    soundRef.current = sound;
  }, [sound]);
  /** Bumped after each action, so the list is fetched again at once. */
  const [reloads, setReloads] = useState(0);
  const setLang = (l: Lang) => {
    setLangState(l);
    localStorage.setItem("obhoy.triage.lang", l);
  };

  const signOut = useCallback((note?: string) => {
    api.clearSession();
    setSession(null);
    setMe(null);
    setRequests([]);
    setSelectedId(null);
    setSignInNote(note ?? null);
  }, []);

  const token = session?.token ?? null;

  // Who we are, the list, live updates, a slow poll as a fallback, and the clock.
  useEffect(() => {
    if (!token) return;
    let alive = true;
    const load = () =>
      api.getRequests(token).then(
        (r) => {
          if (!alive) return;
          setRequests(r.requests);
          setUnread(r.unread ?? 0);
          setOffset(clockOffset(r.serverTime));
          setOnline(true);
        },
        (e) => {
          if (!alive) return;
          if (e instanceof api.ApiError && e.status === 401) signOut();
          else setOnline(false);
        },
      );
    api.getMe(token).then((m) => alive && setMe(m), () => undefined);
    void load();
    const socket = io(SOCKET_URL, { auth: { token }, transports: ["websocket", "polling"] });
    socket.on("bell", (p: { unread: number }) => setUnread(p.unread));
    socket.on("request:new", () => {
      if (soundRef.current) chime();
      void load();
    });
    socket.on("request:changed", () => void load());
    socket.on("connect", () => {
      setOnline(true);
      void load();
    });
    socket.on("disconnect", () => setOnline(false));
    socket.on("connect_error", (err) => {
      if (err.message === "unauthorised") signOut();
      else setOnline(false);
    });
    const poll = setInterval(load, POLL_MS);
    return () => {
      alive = false;
      socket.disconnect();
      clearInterval(poll);
    };
  }, [token, signOut]);

  useEffect(() => {
    if (!token || reloads === 0) return;
    let alive = true;
    api.getRequests(token).then(
      (r) => {
        if (!alive) return;
        setRequests(r.requests);
        setUnread(r.unread ?? 0);
        setOffset(clockOffset(r.serverTime));
      },
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, [token, reloads]);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const serverNow = now + offset;

  const { waiting, coming, earlier } = useMemo(() => {
    const waiting = requests
      .filter((r) => isWaiting(r, serverNow))
      .sort((a, b) => LEVEL_RANK[a.case.level] - LEVEL_RANK[b.case.level] || a.deadline.localeCompare(b.deadline));
    const coming = requests
      .filter((r) => isComing(r))
      .sort((a, b) => LEVEL_RANK[a.case.level] - LEVEL_RANK[b.case.level] || (a.case.holdUntil ?? "").localeCompare(b.case.holdUntil ?? ""));
    const shown = new Set([...waiting, ...coming].map((r) => r.id));
    const earlier = requests.filter((r) => !shown.has(r.id)).slice(0, 30);
    return { waiting, coming, earlier };
  }, [requests, serverNow]);

  const selected = requests.find((r) => r.id === selectedId) ?? null;

  const open = (r: api.DeskRequest) => {
    setSelectedId(r.id);
    if (token && r.status === "waiting" && !r.readAt) {
      // Opening it takes it off the bell.
      setRequests((rs) => rs.map((x) => (x.id === r.id ? { ...x, readAt: new Date().toISOString() } : x)));
      api.markRead(token, r.id).catch(() => undefined);
    }
  };

  const say = (key: TriageKey) => {
    setToast(tt(lang, key));
    setTimeout(() => setToast(null), 5000);
  };
  const guard = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
    } catch (e) {
      if (e instanceof api.ApiError && e.status === 401) return signOut();
      const reason = e instanceof api.ApiError ? e.body.reason : undefined;
      say(reason === "already_taken" || reason === "timed_out" || reason === "not_waiting" ? (`err.${reason}` as TriageKey) : "err.generic");
    }
    setReloads((n) => n + 1);
  };
  const actions: Actions | null =
    token && selected
      ? {
          accept: (doctorName) => guard(() => api.accept(token, selected.id, doctorName)),
          forward: (reason) => guard(() => api.redirect(token, selected.id, reason)),
          arrived: () => guard(() => api.arrived(token, selected.id)),
          askBlood: (bags, group) => guard(() => api.requestBlood(token, selected.id, bags, group)),
        }
      : null;

  const hospitalName = me?.hospital ? (lang === "bn" ? me.hospital.nameBn : me.hospital.nameEn) : (session?.user.displayName ?? "");

  return (
    <div lang={lang} className="mx-auto flex min-h-dvh max-w-[1200px] flex-col px-3 pb-6 sm:px-5">
      <header className="sticky top-0 z-[1000] -mx-3 flex flex-wrap items-center gap-2 px-3 py-3 bottom-bar sm:-mx-5 sm:px-5" style={{ borderTop: 0 }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/obhoy-logo.svg" alt="" width={34} height={34} className="h-[34px] w-[34px]" />
        <div className="leading-tight">
          <p className="text-[24px] font-bold tracking-tight">
            Obhoy <span className="text-base font-medium text-wine">{tt(lang, "app.name")}</span>
          </p>
          <p className="text-xs text-ink-2">{session ? hospitalName : tt(lang, "app.tagline")}</p>
        </div>
        <div className="ml-auto flex items-center gap-2">
          {session ? (
            <>
              <span className={`hidden items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold sm:flex ${online ? "bg-white/80 text-ink-2" : "bg-amber-soft text-amber"}`}>
                <span className={`h-2 w-2 rounded-full ${online ? "bg-ok" : "bg-amber"}`} />
                {online ? tt(lang, "common.live") : tt(lang, "common.reconnecting")}
              </span>
              <button
                type="button"
                onClick={() => {
                  const next = !sound;
                  setSound(next);
                  localStorage.setItem("obhoy.triage.sound", next ? "on" : "off");
                  if (next) chime();
                }}
                aria-pressed={sound}
                className="h-11 rounded-full border border-line bg-white/80 px-3 text-sm font-semibold text-ink-2"
              >
                {tt(lang, sound ? "sound.on" : "sound.off")}
              </button>
              <span className="relative flex h-11 w-11 items-center justify-center rounded-full border border-line bg-white/80 text-wine" role="status" aria-label={tt(lang, "bell.label", { n: unread })}>
                <BellIcon />
                {unread > 0 ? (
                  <span className="absolute -right-1 -top-1 flex h-6 min-w-6 items-center justify-center rounded-full bg-danger px-1.5 text-xs font-bold text-white">{unread}</span>
                ) : null}
              </span>
            </>
          ) : null}
          <div className="flex rounded-full border border-white bg-white/70 p-1 text-sm font-semibold" role="group" aria-label="Language">
            {(["en", "bn"] as const).map((l) => (
              <button key={l} type="button" aria-pressed={lang === l} onClick={() => setLang(l)} className={`h-9 min-w-12 rounded-full px-3 ${lang === l ? "bg-wine text-white" : "text-ink-2"}`}>
                {l === "en" ? "EN" : "বাং"}
              </button>
            ))}
          </div>
          {session ? (
            <button type="button" onClick={() => signOut()} className="h-11 rounded-full border border-line bg-white/80 px-3 text-sm font-semibold">
              {tt(lang, "common.signOut")}
            </button>
          ) : null}
        </div>
      </header>

      {!session ? (
        <SignIn
          lang={lang}
          note={signInNote}
          onSignedIn={(s) => {
            api.saveSession(s);
            setSignInNote(null);
            setSession(s);
            chime(); // the click unlocks sound for later chimes
          }}
        />
      ) : (
        <div className="mt-2 grid flex-1 gap-4 lg:grid-cols-[380px_minmax(0,1fr)]">
          <nav className={`flex flex-col gap-4 ${selected ? "hidden lg:flex" : ""}`} aria-label="Cases">
            {[
              { key: "list.waiting" as const, rows: waiting },
              { key: "list.coming" as const, rows: coming },
              { key: "list.earlier" as const, rows: earlier },
            ].map(({ key, rows }) =>
              rows.length ? (
                <section key={key} className="flex flex-col gap-2">
                  <h2 className="px-1 text-sm font-semibold text-ink-2">
                    {tt(lang, key)} · {rows.length}
                  </h2>
                  {rows.map((r) => (
                    <CaseRow key={r.id} lang={lang} r={r} now={serverNow} selected={r.id === selectedId} onOpen={() => open(r)} />
                  ))}
                </section>
              ) : null,
            )}
            {!waiting.length && !coming.length ? <p className="glass p-4 text-sm text-ink-2">{tt(lang, "list.none")}</p> : null}
          </nav>

          <main className={selected ? "" : "hidden lg:block"}>
            {selected && actions ? (
              <div className="flex flex-col gap-2">
                <button type="button" onClick={() => setSelectedId(null)} className="h-11 self-start rounded-full border border-line bg-white/80 px-4 text-sm font-semibold lg:hidden">
                  ← {tt(lang, "common.back")}
                </button>
                <CaseDetail key={selected.id} lang={lang} r={selected} now={serverNow} actions={actions} />
              </div>
            ) : (
              <p className="glass p-6 text-center text-ink-2">{tt(lang, "list.pick")}</p>
            )}
          </main>
        </div>
      )}

      <p className="mt-6 text-center text-xs text-ink-2">{tt(lang, "common.demo")}</p>

      {toast ? (
        <p role="alert" className="fixed inset-x-0 bottom-4 z-[1100] mx-auto w-fit max-w-[90vw] rounded-full bg-ink px-5 py-3 text-sm font-semibold text-white shadow-lg">
          {toast}
        </p>
      ) : null}
    </div>
  );
}
