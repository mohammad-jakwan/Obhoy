"use client";
// Obhoy Triage: the hospital emergency desk. A sidebar with 8 pages, a top bar
// with the live dot, the time, the language switch and the bell, and the page.
// Live updates come over Socket.io (with a slow poll as a fallback); all
// countdowns run on the server's clock.
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { io } from "socket.io-client";
import { SOCKET_URL } from "@/help/api";
import type { Lang } from "@/help/texts";
import * as api from "./api";
import { CaseDetail, CaseRow, isComing, isWaiting, type Actions } from "./CaseView";
import { BedsPage, BloodPage, DoctorsPage, Empty, ForecastPage, LangSwitch, PricesPage, SettingsPage, StatCards, lowBlood } from "./pages";
import { SignIn } from "./SignIn";
import { ago, deskDateTime, initials, num, tt, type TriageKey } from "./texts";
import { fresh } from "./fresh";
import { urgentFirst } from "./sort";
import { bellEvents, unreadSince } from "./bell";
import { BellPanel } from "./BellPanel";

const POLL_MS = 20_000;
const DESK_POLL_MS = 60_000;

const PAGES = ["overview", "incoming", "beds", "blood", "doctors", "forecast", "prices", "settings"] as const;
type Page = (typeof PAGES)[number];
const PAGE_TITLE: Record<Page, TriageKey> = {
  overview: "nav.overview",
  incoming: "nav.incoming",
  beds: "nav.beds",
  blood: "nav.blood",
  doctors: "nav.doctors",
  forecast: "nav.forecast",
  prices: "nav.prices",
  settings: "nav.settings",
};
/** The case list beside the open case; on a wide screen both fill the window, as in the picture. */
const CASE_GRID = "grid items-start gap-4 lg:min-h-0 lg:flex-1 lg:grid-cols-[minmax(0,1.42fr)_minmax(0,1fr)] lg:items-stretch";

const pageFromHash = (): Page => {
  const h = typeof window === "undefined" ? "" : window.location.hash.replace("#", "");
  return (PAGES as readonly string[]).includes(h) ? (h as Page) : "overview";
};

/**
 * How far the server's clock is ahead of this browser's (ms). Falls back to 0
 * when the answer has no valid serverTime (e.g. an older server), so a missing
 * field can never turn every time on the desk into NaN.
 */
function clockOffset(serverTime: unknown): number {
  const t = typeof serverTime === "string" ? Date.parse(serverTime) : NaN;
  return Number.isFinite(t) ? t - Date.now() : 0;
}

/**
 * One row per case: a desk has one request per case, so a second row for the
 * same case (or the same request) is a copy and is dropped. The server sends
 * the newest first, so the first one seen is kept.
 */
export function oneRowPerCase(rows: api.DeskRequest[]): api.DeskRequest[] {
  const seen = new Set<string>();
  return rows.filter((r) => {
    const k = r.case.id;
    if (seen.has(k) || seen.has(r.id)) return false;
    seen.add(k);
    seen.add(r.id);
    return true;
  });
}

/** A short two-tone chime for a new case (no sound file needed). */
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
    <svg viewBox="0 0 24 24" width={24} height={24} fill="currentColor" aria-hidden>
      <path d="M12 2.5a6.5 6.5 0 0 0-6.5 6.5v4.3l-1.6 2.6A1 1 0 0 0 4.8 17.5h14.4a1 1 0 0 0 .9-1.6l-1.6-2.6V9A6.5 6.5 0 0 0 12 2.5Z" />
      <path d="M9.5 19a2.5 2.5 0 0 0 5 0h-5Z" />
    </svg>
  );
}

function MenuIcon() {
  return (
    <svg viewBox="0 0 24 24" width={22} height={22} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden>
      <path d="M4 7h16M4 12h16M4 17h16" />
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
const writeStore = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* private mode */
  }
};
const noSubscribe = () => () => {};

/** The desk keeps its sign-in, language and sound setting in the browser, so it only runs there. */
export function TriageApp() {
  const inBrowser = useSyncExternalStore(noSubscribe, () => true, () => false);
  return (
    <>
      <div className="triage-bg" aria-hidden />
      {inBrowser ? <Desk /> : <p className="py-20 text-center text-2xl font-bold text-t-ink">Obhoy Triage</p>}
    </>
  );
}

function Desk() {
  const [lang, setLangState] = useState<Lang>(() => (readStore("obhoy.triage.lang") === "bn" ? "bn" : "en"));
  const [session, setSession] = useState<api.Session | null>(() => api.loadSession());
  const [me, setMe] = useState<api.Me | null>(null);
  const [desk, setDesk] = useState<api.Desk | null>(null);
  const [deskFailed, setDeskFailed] = useState(false);
  const [requests, setRequests] = useState<api.DeskRequest[]>([]);
  const [unread, setUnread] = useState(0);
  const [offset, setOffset] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [online, setOnline] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [sound, setSoundState] = useState(() => readStore("obhoy.triage.sound") !== "off");
  const [toast, setToast] = useState<string | null>(null);
  const [signInNote, setSignInNote] = useState<string | null>(null);
  const [page, setPageState] = useState<Page>(pageFromHash);
  const [menuOpen, setMenuOpen] = useState(false);
  /** Bumped on each new case, so the bell's ring animation plays again. */
  const [rings, setRings] = useState(0);
  /** The bell's panel, and when it was last opened (remembered, so "new" survives a reload). */
  const [bellOpen, setBellOpen] = useState(false);
  const [seenAt, setSeenAt] = useState(() => Number(readStore("obhoy.triage.bellSeen")) || Date.now());
  const [panelSeen, setPanelSeen] = useState(seenAt);
  /** Bumped after each action, so the lists and the desk are fetched again at once. */
  const [reloads, setReloads] = useState(0);
  /** Which page's "saved" note shows (the page itself starts afresh when its data reloads). */
  const [savedOn, setSavedOn] = useState<"beds" | "blood" | null>(null);
  const soundRef = useRef(sound);
  useEffect(() => {
    soundRef.current = sound;
  }, [sound]);

  const setLang = (l: Lang) => {
    setLangState(l);
    writeStore("obhoy.triage.lang", l);
  };
  const setSound = (on: boolean) => {
    setSoundState(on);
    writeStore("obhoy.triage.sound", on ? "on" : "off");
    if (on) chime();
  };
  const go = useCallback((p: Page) => {
    setPageState(p);
    setMenuOpen(false);
    setSavedOn(null);
    if (window.location.hash !== `#${p}`) window.history.replaceState(null, "", `#${p}`);
  }, []);
  useEffect(() => {
    const onHash = () => setPageState(pageFromHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const signOut = useCallback((note?: string) => {
    api.clearSession();
    setSession(null);
    setMe(null);
    setDesk(null);
    setRequests([]);
    setSelectedId(null);
    setSignInNote(note ?? null);
  }, []);

  const token = session?.token ?? null;

  // Lists and desk answers can land out of order (socket, poll and each action
  // all reload). Each call gets a number; an answer older than the one already
  // shown is dropped, so the list never jumps back to old data.
  const requestsSeq = useRef({ sent: 0, shown: 0 });
  const deskSeq = useRef({ sent: 0, shown: 0 });

  // Who we are, the lists, the hospital at a glance, live updates and slow polls.
  useEffect(() => {
    if (!token) return;
    let alive = true;
    const load = () => {
      const newest = fresh(requestsSeq);
      return api.getRequests(token).then(
        (r) => {
          if (!alive || !newest()) return;
          setRequests(oneRowPerCase(r.requests));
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
    };
    const loadDesk = () => {
      const newest = fresh(deskSeq);
      return api.getDesk(token).then(
        (d) => {
          if (!alive || !newest()) return;
          setDesk(d);
          setDeskFailed(false);
        },
        () => alive && setDeskFailed(true),
      );
    };
    api.getMe(token).then((m) => alive && setMe(m), () => undefined);
    void load();
    void loadDesk();
    const socket = io(SOCKET_URL, { auth: { token }, transports: ["websocket", "polling"] });
    socket.on("bell", (p: { unread: number }) => setUnread(p.unread));
    socket.on("request:new", () => {
      if (soundRef.current) chime();
      setRings((n) => n + 1);
      void load();
    });
    socket.on("request:changed", () => {
      void load();
      void loadDesk();
    });
    // The family's phone moved: move the dot without reloading the lists.
    socket.on("case:location", (p: { caseId: string; lat: number; lng: number; at: string }) =>
      setRequests((cur) => cur.map((r) => (r.case.id === p.caseId && r.case.live !== undefined ? { ...r, case: { ...r.case, live: { lat: p.lat, lng: p.lng, at: p.at } } } : r))),
    );
    // A planner on Radar raised (or ended) a mass casualty alert for this district.
    socket.on("mass-casualty", () => {
      if (soundRef.current) chime();
      setRings((n) => n + 1);
      void loadDesk();
    });
    socket.on("mass-casualty:end", () => void loadDesk());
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
    const deskPoll = setInterval(loadDesk, DESK_POLL_MS);
    return () => {
      alive = false;
      socket.disconnect();
      clearInterval(poll);
      clearInterval(deskPoll);
    };
  }, [token, signOut]);

  useEffect(() => {
    if (!token || reloads === 0) return;
    let alive = true;
    const newestRequests = fresh(requestsSeq);
    const newestDesk = fresh(deskSeq);
    api.getRequests(token).then(
      (r) => {
        if (!alive || !newestRequests()) return;
        setRequests(oneRowPerCase(r.requests));
        setUnread(r.unread ?? 0);
        setOffset(clockOffset(r.serverTime));
      },
      () => undefined,
    );
    api.getDesk(token).then((d) => alive && newestDesk() && setDesk(d), () => undefined);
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
    // Critical, then Serious, then Stable; within a level the least time left first (src/triage/sort.ts).
    const waiting = urgentFirst(
      requests.filter((r) => isWaiting(r, serverNow)),
      (r) => r.case.level,
      (r) => r.deadline,
    );
    const coming = urgentFirst(
      requests.filter((r) => isComing(r)),
      (r) => r.case.level,
      (r) => r.case.holdUntil,
    );
    const shown = new Set([...waiting, ...coming].map((r) => r.id));
    const earlier = requests.filter((r) => !shown.has(r.id)).slice(0, 30);
    return { waiting, coming, earlier };
  }, [requests, serverNow]);

  // The open case: the one chosen, else the most urgent waiting one (or, on
  // Incoming cases, the first case coming in).
  const chosen = requests.find((r) => r.id === selectedId) ?? null;
  const selected = chosen ?? waiting[0] ?? (page === "incoming" ? (coming[0] ?? null) : null);

  const bell = useMemo(() => bellEvents(requests), [requests]);
  // This desk's donor asks to families, newest first (for the Blood bank page).
  const donorAsks = useMemo(
    () => requests.flatMap((r) => (r.status === "accepted" ? r.bloodRequests : [])).sort((a, b) => Date.parse(b.at) - Date.parse(a.at)),
    [requests],
  );
  // Unopened waiting cases still count, plus any event since the panel was last opened.
  const bellCount = Math.max(unread, unreadSince(bell, seenAt));
  const toggleBell = () => {
    if (bellOpen) return setBellOpen(false);
    setPanelSeen(seenAt);
    const t = Date.now() + offset;
    setSeenAt(t);
    writeStore("obhoy.triage.bellSeen", String(t));
    setBellOpen(true);
  };
  const closeBell = useCallback(() => setBellOpen(false), []);

  const open = (r: api.DeskRequest) => {
    setSelectedId(r.id);
    if (token && r.status === "waiting" && !r.readAt) {
      // Opening it takes it off the bell.
      setRequests((rs) => rs.map((x) => (x.id === r.id ? { ...x, readAt: new Date().toISOString() } : x)));
      api.markRead(token, r.id).catch(() => undefined);
    }
  };

  const say = (text: string) => {
    setToast(text);
    setTimeout(() => setToast(null), 5000);
  };
  /** Runs a desk action; true when the server took it. */
  const guard = async (fn: () => Promise<unknown>): Promise<boolean> => {
    let ok = false;
    try {
      await fn();
      ok = true;
    } catch (e) {
      if (e instanceof api.ApiError && e.status === 401) {
        signOut();
        return false;
      }
      const reason = e instanceof api.ApiError ? e.body.reason : undefined;
      const known = ["already_taken", "timed_out", "not_waiting", "unchanged", "not_open", "group_known", "closed", "not_accepted", "group_needed"];
      say(tt(lang, reason && known.includes(reason) ? (`err.${reason}` as TriageKey) : "err.generic"));
    }
    setReloads((n) => n + 1);
    return ok;
  };
  const actions: Actions | null = token
    ? {
        // The server checks the bed, blood and equipment again: a refusal comes back to offer Forward.
        accept: async (id, pick) => {
          let refused: api.Missing[] | null = null;
          await guard(async () => {
            try {
              await api.accept(token, id, pick);
            } catch (e) {
              if (e instanceof api.ApiError && e.body.reason === "no_longer") refused = (e.body.missing as api.Missing[] | undefined) ?? [];
              else throw e;
            }
          });
          return refused ? { refused } : undefined;
        },
        // The case leaves this desk: close it and say where it went.
        forward: async (id, reason) => {
          let asked = 0;
          const ok = await guard(async () => {
            asked = (await api.redirect(token, id, reason)).asked ?? 0;
          });
          if (ok) {
            setSelectedId((cur) => (cur === id ? null : cur));
            say(tt(lang, asked ? "forward.done" : "forward.doneNone"));
          }
        },
        arrived: async (id) => void (await guard(() => api.arrived(token, id))),
        change: async (id, level, type, reason) => void (await guard(() => api.changeCase(token, id, level, type, reason))),
        askBlood: async (id, bags, group) => void (await guard(() => api.requestBlood(token, id, bags, group))),
        askGroup: async (id) => void (await guard(() => api.askBloodGroup(token, id))),
        // No toast: without a road route the map simply draws a straight line.
        route: (id) => api.getRoute(token, id).then((r) => r.route, () => null),
      }
    : null;
  const saveStock = async (blood: { group: string; bags: number }[], vials: number) => {
    if (!token || !desk) return false;
    try {
      await api.saveStock(token, desk.id, blood, vials);
      setReloads((n) => n + 1);
      return true;
    } catch (e) {
      if (e instanceof api.ApiError && e.status === 401) signOut();
      else say(tt(lang, "err.generic"));
      return false;
    }
  };

  const saveBeds = async (units: { unit: string; freeBeds: number }[]) => {
    if (!token || !desk) return false;
    try {
      await api.saveBeds(token, desk.id, units);
      setReloads((n) => n + 1);
      return true;
    } catch (e) {
      if (e instanceof api.ApiError && e.status === 401) signOut();
      else say(tt(lang, "err.generic"));
      return false;
    }
  };

  const hospitalName = me?.hospital ? (lang === "bn" ? me.hospital.nameBn : me.hospital.nameEn) : desk ? (lang === "bn" ? desk.nameBn : desk.nameEn) : "";
  const displayName = me?.displayName ?? session?.user.displayName ?? "";
  const hospitalPoint = desk ? { lat: desk.lat, lng: desk.lng } : me?.hospital?.lat != null && me.hospital.lng != null ? { lat: me.hospital.lat, lng: me.hospital.lng } : null;
  const bloodLow = lowBlood(desk).length > 0;

  if (!session) {
    return (
      <div lang={lang} className="mx-auto flex min-h-dvh max-w-[1200px] flex-col px-4 py-4 text-t-ink">
        <header className="flex items-center gap-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/obhoy-logo.svg" alt="" width={30} height={30} />
          <p className="text-[22px] font-bold tracking-tight">
            Obhoy <span className="text-sm font-medium text-t-wine">{tt(lang, "app.name")}</span>
          </p>
          <div className="ml-auto">
            <LangSwitch lang={lang} setLang={setLang} />
          </div>
        </header>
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
        <p className="mt-auto pt-6 text-center text-xs text-t-ink-3">{tt(lang, "common.demo")}</p>
      </div>
    );
  }

  const nav = (
    <nav aria-label="Triage" className="flex flex-col gap-1">
      {PAGES.map((p) => {
        const on = page === p;
        return (
          <button
            key={p}
            type="button"
            onClick={() => go(p)}
            aria-current={on ? "page" : undefined}
            className={`relative flex h-12 items-center gap-2 rounded-[4px] pl-5 pr-3 text-left text-base ${on ? "bg-t-hover font-semibold text-t-ink" : "text-t-ink hover:bg-t-hover/60"}`}
          >
            {on ? <span className="absolute inset-y-0 left-0 w-1 rounded-l-[4px] bg-t-wine" aria-hidden /> : null}
            <span className="flex-1">{tt(lang, PAGE_TITLE[p])}</span>
            {p === "incoming" && waiting.length ? (
              <span className="rounded-[4px] bg-t-red-soft px-2 py-0.5 text-[13px] font-semibold tabular-nums text-t-red">{num(lang, waiting.length)}</span>
            ) : null}
            {p === "blood" && bloodLow ? (
              <span className="flex h-4 w-4 items-center justify-center rounded-full bg-t-amber text-[11px] font-bold text-white" role="img" aria-label={tt(lang, "nav.bloodLow")}>
                !
              </span>
            ) : null}
          </button>
        );
      })}
    </nav>
  );

  const dutyCard = (
    <div className="rounded-[4px] border border-t-line bg-white/70 px-4 py-3">
      <p className="text-sm font-semibold leading-tight text-t-ink">{hospitalName}</p>
      <p className="mt-1 text-xs text-t-ink-2">{tt(lang, "desk.duty", { name: displayName })}</p>
      <button type="button" onClick={() => signOut()} className="mt-1 text-xs font-semibold text-t-wine hover:underline">
        {tt(lang, "common.signOut")}
      </button>
    </div>
  );

  const caseList = (rows: api.DeskRequest[], withForward = false) =>
    rows.map((r) => (
      <CaseRow key={r.id} lang={lang} r={r} now={serverNow} selected={selected?.id === r.id} onOpen={() => open(r)} actions={actions} withForward={withForward} doctors={desk?.doctors ?? []} />
    ));

  const detail = (
    <section className={`t-panel min-w-0 flex-col p-5 lg:min-h-0 ${chosen ? "flex" : "hidden lg:flex"}`} aria-label={tt(lang, "list.pick")}>
      {chosen ? (
        <button type="button" onClick={() => setSelectedId(null)} className="mb-3 h-10 rounded-[4px] border border-t-line bg-white px-3 text-sm font-semibold text-t-ink lg:hidden">
          ← {tt(lang, "common.back")}
        </button>
      ) : null}
      {selected && actions ? (
        <CaseDetail key={selected.id} lang={lang} r={selected} now={serverNow} actions={actions} hospital={hospitalPoint} doctors={desk?.doctors ?? []} />
      ) : (
        <p className="py-10 text-center text-[15px] text-t-ink-2">{tt(lang, "list.pick")}</p>
      )}
    </section>
  );

  const listPanel = (title: string, body: React.ReactNode, seeAll?: boolean) => (
    <section className={`t-panel flex min-w-0 flex-col lg:min-h-0 ${chosen ? "hidden lg:flex" : ""}`}>
      <div className="flex items-center justify-between px-5 pb-3 pt-5">
        <h2 className="text-[21px] font-semibold text-t-ink">{title}</h2>
        {seeAll ? (
          <button type="button" onClick={() => go("incoming")} className="text-sm font-semibold text-t-wine hover:underline">
            {tt(lang, "list.seeAll")}
          </button>
        ) : null}
      </div>
      <div className="flex flex-col gap-1 px-3 pb-4 lg:min-h-0 lg:flex-1 lg:overflow-y-auto">{body}</div>
    </section>
  );

  const deskPage = (render: (d: api.Desk) => React.ReactNode) => (desk ? render(desk) : <Empty title={deskFailed ? tt(lang, "err.load") : "…"} />);

  const fits = page === "overview" || page === "incoming";
  const content =
    page === "overview" ? (
      <div className="flex flex-col gap-4 lg:h-full">
        <StatCards lang={lang} desk={desk} waiting={waiting} />
        <div className={CASE_GRID}>
          {listPanel(tt(lang, "list.title"), waiting.length ? caseList(waiting) : <p className="px-2 py-6 text-[15px] text-t-ink-2">{tt(lang, "list.none")}</p>, true)}
          {detail}
        </div>
      </div>
    ) : page === "incoming" ? (
      <div className={`${CASE_GRID} lg:h-full`}>
        {listPanel(
          tt(lang, "nav.incoming"),
          <>
            {[
              { key: "list.waiting" as const, rows: waiting },
              { key: "list.coming" as const, rows: coming },
              { key: "list.earlier" as const, rows: earlier },
            ].map(({ key, rows }) =>
              rows.length ? (
                <div key={key} className="flex flex-col gap-1">
                  <h3 className="px-2 pb-1 pt-3 text-sm font-semibold text-t-ink-2">
                    {tt(lang, key)} · {num(lang, rows.length)}
                  </h3>
                  {caseList(rows, true)}
                </div>
              ) : null,
            )}
            {!waiting.length ? <p className="px-2 py-4 text-[15px] text-t-ink-2">{tt(lang, "list.none")}</p> : null}
          </>,
        )}
        {detail}
      </div>
    ) : page === "beds" ? (
      deskPage((d) => (
        <BedsPage key={d.units.map((u) => `${u.unit}${u.freeBeds}${u.updatedAt}`).join()} lang={lang} desk={d} now={serverNow} onSave={saveBeds} saved={savedOn === "beds"} setSaved={(s) => setSavedOn(s ? "beds" : null)} />
      ))
    ) : page === "blood" ? (
      deskPage((d) => (
        <BloodPage
          key={`${d.antivenomUpdatedAt ?? ""}|${d.blood.map((b) => b.updatedAt).join()}`}
          lang={lang}
          desk={d}
          now={serverNow}
          onSave={saveStock}
          asks={donorAsks}
          saved={savedOn === "blood"}
          setSaved={(s) => setSavedOn(s ? "blood" : null)}
        />
      ))
    ) : page === "doctors" ? (
      deskPage((d) => <DoctorsPage lang={lang} desk={d} now={serverNow} />)
    ) : page === "forecast" ? (
      <ForecastPage lang={lang} />
    ) : page === "prices" ? (
      deskPage((d) => <PricesPage lang={lang} desk={d} />)
    ) : (
      <SettingsPage lang={lang} setLang={setLang} sound={sound} setSound={setSound} testSound={chime} me={me} email={null} onSignOut={() => signOut()} />
    );

  return (
    <div lang={lang} className={`flex min-h-dvh gap-[18px] p-3.5 text-t-ink ${fits ? "lg:h-dvh lg:min-h-[720px]" : ""}`}>
      {/* Sidebar: always shown on a wide screen, a drawer on a narrow one. */}
      <aside
        className={`t-panel fixed inset-y-3.5 left-3.5 z-[1100] w-[228px] flex-col justify-between p-3 lg:sticky lg:top-3.5 lg:z-auto lg:flex lg:h-[calc(100dvh-28px)] ${menuOpen ? "flex bg-white" : "hidden"}`}
      >
        <div className="flex flex-col gap-6">
          <div className="flex items-center gap-2 px-2 pt-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/obhoy-logo.svg" alt="" width={30} height={30} className="h-[30px] w-[30px]" />
            <p className="text-[22px] font-bold tracking-tight text-t-ink">
              Obhoy <span className="text-sm font-medium text-t-wine">{tt(lang, "app.name")}</span>
            </p>
          </div>
          {nav}
        </div>
        <div className="flex flex-col gap-2">
          {dutyCard}
          <p className="px-1 text-[11px] leading-snug text-t-ink-3">{tt(lang, "common.demo")}</p>
        </div>
      </aside>
      {menuOpen ? <button type="button" aria-label={tt(lang, "common.cancel")} onClick={() => setMenuOpen(false)} className="fixed inset-0 z-[1050] bg-black/20 lg:hidden" /> : null}

      <div className="flex min-w-0 flex-1 flex-col gap-[18px] lg:min-h-0">
        <header className="t-panel flex flex-wrap items-center gap-x-5 gap-y-2 px-6 py-2.5">
          <button type="button" onClick={() => setMenuOpen(true)} aria-label={tt(lang, "nav.menu")} className="-ml-2 flex h-10 w-10 items-center justify-center rounded-[4px] text-t-ink-2 hover:bg-t-hover lg:hidden">
            <MenuIcon />
          </button>
          <h1 className="text-2xl font-bold text-t-ink">{tt(lang, PAGE_TITLE[page])}</h1>
          <span className={`flex items-center gap-1.5 text-[15px] font-semibold ${online ? "text-t-green" : "text-t-amber"}`} role="status">
            <span className={`h-2.5 w-2.5 rounded-full ${online ? "bg-t-green" : "bg-t-amber"}`} aria-hidden />
            {online ? tt(lang, "common.live") : tt(lang, "common.reconnecting")}
          </span>
          <span className="hidden text-[15px] text-t-ink-2 sm:inline">{deskDateTime(lang, serverNow)}</span>
          <div className="ml-auto flex items-center gap-4">
            <LangSwitch lang={lang} setLang={setLang} />
            <div className="relative">
              <button
                key={rings}
                type="button"
                data-bell
                onClick={toggleBell}
                aria-expanded={bellOpen}
                aria-haspopup="dialog"
                aria-label={tt(lang, "bellp.open", { n: bellCount })}
                className={`relative flex h-11 w-11 items-center justify-center rounded-[4px] bg-t-hover text-t-ink-2 hover:text-t-ink ${rings ? "t-ring" : ""}`}
              >
                <BellIcon />
                {bellCount > 0 ? (
                  <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-t-wine px-1 text-[11px] font-bold text-white ring-2 ring-white">
                    {num(lang, bellCount)}
                  </span>
                ) : null}
              </button>
              {bellOpen ? (
                <BellPanel
                  lang={lang}
                  events={bell}
                  seenAt={panelSeen}
                  unopened={new Set(requests.filter((x) => x.status === "waiting" && !x.readAt).map((x) => x.id))}
                  now={serverNow}
                  sound={sound}
                  setSound={setSound}
                  onClose={closeBell}
                  onPick={(e) => {
                    setBellOpen(false);
                    const r = requests.find((x) => x.id === e.requestId);
                    if (e.kind === "donorAsk" || e.kind === "donors") return go("blood");
                    go(r && (isWaiting(r, serverNow) || isComing(r)) ? "incoming" : "overview");
                    if (r) open(r);
                  }}
                />
              ) : null}
            </div>
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-t-hover text-sm font-semibold text-t-ink" title={displayName} aria-label={displayName}>
              {initials(displayName)}
            </span>
          </div>
        </header>

        {desk?.alerts?.map((a) => (
          <section key={a.id} role="alert" className="t-panel border-t-red bg-t-red-soft/60 px-5 py-3">
            <p className="text-base font-bold text-t-red">{tt(lang, "mass.title", { district: lang === "bn" ? a.nameBn : a.nameEn })}</p>
            <p className="text-[15px] text-t-ink">{a.note}</p>
            <p className="text-xs text-t-ink-2">{tt(lang, "mass.from", { ago: ago(lang, a.createdAt, serverNow) })}</p>
          </section>
        ))}
        <main className="min-w-0 flex-1 lg:min-h-0">{content}</main>
        <p className="text-center text-xs text-t-ink-3 lg:hidden">{tt(lang, "common.demo")}</p>
      </div>

      {toast ? (
        <p role="alert" className="fixed inset-x-0 bottom-4 z-[1200] mx-auto w-fit max-w-[90vw] rounded-[4px] bg-t-ink px-5 py-3 text-sm font-semibold text-white shadow-lg">
          {toast}
        </p>
      ) : null}
    </div>
  );
}
