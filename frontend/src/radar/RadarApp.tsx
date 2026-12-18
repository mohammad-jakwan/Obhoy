"use client";
// Obhoy Radar: the health planner's screen. A sidebar, a top bar (live dot,
// time, demo label, search, language, bell), the ICU beds tab with print and
// mass casualty, and the page. It updates live over Socket.io when a desk saves
// its beds, a case goes unplaced or an alert is raised; a slow poll backs it up.
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { io } from "socket.io-client";
import { SOCKET_URL } from "@/help/api";
import type { Lang } from "@/help/texts";
import { LangSwitch } from "@/triage/pages";
import * as api from "./api";
import { CountryMap } from "./CountryMap";
import { DistrictCard, DistrictTiles, SupportList, TopCards, UnplacedPanel, nameOf, timeOfDay12 } from "./Overview";
import { Empty, ForecastPage, HospitalsPage, PlanPage, SettingsPage } from "./pages";
import { deskDateTime, initials, rt, type RadarKey } from "./texts";

const POLL_MS = 60_000;
const PAGES = ["overview", "map", "forecast", "hospitals", "plan", "settings"] as const;
type Page = (typeof PAGES)[number];
const TITLE: Record<Page, RadarKey> = {
  overview: "nav.overview",
  map: "nav.map",
  forecast: "nav.forecast",
  hospitals: "nav.hospitals",
  plan: "nav.plan",
  settings: "nav.settings",
};
const pageFromHash = (): Page => {
  const h = typeof window === "undefined" ? "" : window.location.hash.replace("#", "");
  return (PAGES as readonly string[]).includes(h) ? (h as Page) : "overview";
};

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

function BellIcon() {
  return (
    <svg viewBox="0 0 24 24" width={24} height={24} fill="currentColor" aria-hidden>
      <path d="M12 2.5a6.5 6.5 0 0 0-6.5 6.5v4.3l-1.6 2.6A1 1 0 0 0 4.8 17.5h14.4a1 1 0 0 0 .9-1.6l-1.6-2.6V9A6.5 6.5 0 0 0 12 2.5Z" />
      <path d="M9.5 19a2.5 2.5 0 0 0 5 0h-5Z" />
    </svg>
  );
}
function SearchIcon() {
  return (
    <svg viewBox="0 0 24 24" width={18} height={18} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m16 16 4.5 4.5" />
    </svg>
  );
}
function AlertIcon() {
  return (
    <svg viewBox="0 0 24 24" width={18} height={18} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7.5v5.5M12 16.5v.5" />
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

/** Radar keeps its sign-in and language in the browser, so it only runs there. */
export function RadarApp() {
  const inBrowser = useSyncExternalStore(noSubscribe, () => true, () => false);
  return (
    <>
      <div className="triage-bg" aria-hidden />
      {inBrowser ? <Radar /> : <p className="py-20 text-center text-2xl font-bold text-t-ink">Obhoy Radar</p>}
    </>
  );
}

function Radar() {
  const [lang, setLangState] = useState<Lang>(() => (readStore("obhoy.radar.lang") === "bn" ? "bn" : "en"));
  const [session, setSession] = useState<api.Session | null>(() => api.loadSession());
  const [o, setO] = useState<api.Overview | null>(null);
  const [failed, setFailed] = useState(false);
  const [online, setOnline] = useState(true);
  const [now, setNow] = useState(() => Date.now());
  const [page, setPageState] = useState<Page>(pageFromHash);
  const [menuOpen, setMenuOpen] = useState(false);
  const [division, setDivision] = useState("dhaka");
  const [selected, setSelected] = useState<string | null>(null);
  const [plan, setPlan] = useState<Record<string, number>>({});
  const [hospitals, setHospitals] = useState<api.RadarHospital[] | null>(null);
  /** Cases open now by district, for the map; asked again on every case change. */
  const [live, setLive] = useState<api.LiveCases | null>(null);
  const [liveTick, setLiveTick] = useState(0);
  const [hospitalDistrict, setHospitalDistrict] = useState("");
  const [bell, setBell] = useState(0);
  const [massOpen, setMassOpen] = useState(false);
  const [signInNote, setSignInNote] = useState<string | null>(null);
  /** Fetch the overview again now (after raising or ending an alert). */
  const reload = useRef<() => void>(() => undefined);

  const setLang = (l: Lang) => {
    setLangState(l);
    writeStore("obhoy.radar.lang", l);
  };
  const go = useCallback((p: Page) => {
    setPageState(p);
    setMenuOpen(false);
    if (window.location.hash !== `#${p}`) window.history.replaceState(null, "", `#${p}`);
  }, []);
  useEffect(() => {
    const onHash = () => setPageState(pageFromHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(t);
  }, []);

  const signOut = useCallback((note?: string) => {
    api.clearSession();
    setSession(null);
    setO(null);
    setHospitals(null);
    setSignInNote(note ?? null);
  }, []);
  const token = session?.token ?? null;

  // The overview, live updates and a slow poll.
  useEffect(() => {
    if (!token) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const load = () =>
      api.getOverview(token).then(
        (x) => {
          if (!alive) return;
          setO(x);
          setFailed(false);
        },
        (e) => {
          if (!alive) return;
          if (e instanceof api.ApiError && (e.status === 401 || e.status === 403)) signOut();
          else setFailed(true);
        },
      );
    /** Several changes close together are fetched once. */
    const soon = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => void load(), 400);
    };
    reload.current = soon;
    void load();
    const socket = io(SOCKET_URL, { auth: { token }, transports: ["websocket", "polling"] });
    socket.on("beds:changed", soon);
    socket.on("case:changed", (p: { status?: string }) => {
      setLiveTick((n) => n + 1);
      if (p.status === "no_answer" || p.status === "no_hospital") {
        setBell((n) => n + 1);
        soon();
      }
    });
    socket.on("mass-casualty", () => {
      setBell((n) => n + 1);
      soon();
    });
    socket.on("mass-casualty:end", soon);
    socket.on("calm:added", soon);
    socket.on("connect", () => setOnline(true));
    socket.on("disconnect", () => setOnline(false));
    socket.on("connect_error", (err) => {
      if (err.message === "unauthorised") signOut();
      else setOnline(false);
    });
    const poll = setInterval(load, POLL_MS);
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
      socket.disconnect();
      clearInterval(poll);
      reload.current = () => undefined;
    };
  }, [token, signOut]);

  // Hospitals: for the Hospitals page and the search, fetched when first needed and on each update.
  const wantHospitals = page === "hospitals" || page === "map" || hospitals !== null;
  const overviewStamp = o ? `${o.coverage.updatedAt}|${o.coverage.reporting}|${o.national.short}` : "";
  useEffect(() => {
    if (!token || !wantHospitals) return;
    let alive = true;
    api.getHospitals(token).then(
      (r) => alive && setHospitals(r.hospitals),
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, [token, wantHospitals, overviewStamp]);

  // Live cases: only while the map is open; several changes close together are fetched once.
  useEffect(() => {
    if (!token || page !== "map") return;
    let alive = true;
    const t = setTimeout(() => {
      api.getLive(token).then(
        (r) => alive && setLive(r),
        () => undefined,
      );
    }, 300);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [token, page, liveTick, overviewStamp]);

  const districtsById = useMemo(() => new Map((o?.districts ?? []).map((d) => [d.id, d])), [o]);
  // The open district: the one chosen, else the division's own district, else its most short.
  const shownDistrict = (() => {
    if (!o) return null;
    if (selected && districtsById.get(selected)) return districtsById.get(selected)!;
    // Each division has a district of the same name (Dhaka in Dhaka division), as in the picture.
    const inDivision = o.districts.filter((d) => d.divisionId === division);
    return districtsById.get(division) ?? [...inDivision].sort((a, b) => b.short - a.short)[0] ?? null;
  })();

  const openDistrict = (id: string) => {
    const d = districtsById.get(id);
    if (!d) return;
    if (d.divisionId) setDivision(d.divisionId);
    setSelected(id);
    go("overview");
  };
  const chooseDivision = (id: string) => {
    setDivision(id);
    setSelected(null);
  };

  const printOverview = () => {
    go("overview");
    setTimeout(() => window.print(), 150);
  };

  if (!session) {
    return (
      <div lang={lang} className="mx-auto flex min-h-dvh max-w-[1200px] flex-col px-4 py-4 text-t-ink">
        <header className="flex items-center gap-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/obhoy-logo.svg" alt="" width={30} height={30} />
          <p className="text-[22px] font-bold tracking-tight">
            Obhoy <span className="text-sm font-medium text-t-wine">{rt(lang, "app.name")}</span>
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
          }}
        />
        <p className="mt-auto pt-6 text-center text-xs text-t-ink-3">{rt(lang, "common.demoNote")}</p>
      </div>
    );
  }

  const displayName = session.user.displayName;
  const navButton = (p: Page) => {
    const on = page === p;
    return (
      <button
        key={p}
        type="button"
        onClick={() => go(p)}
        aria-current={on ? "page" : undefined}
        className={`relative flex h-12 items-center rounded-[4px] pl-5 pr-3 text-left text-base ${on ? "bg-t-hover font-semibold text-t-ink" : "text-t-ink hover:bg-t-hover/60"}`}
      >
        {on ? <span className="absolute inset-y-0 left-0 w-1 rounded-l-[4px] bg-t-wine" aria-hidden /> : null}
        {rt(lang, TITLE[p])}
      </button>
    );
  };

  const fits = page === "map";
  const content = !o ? (
    <Empty title={failed ? rt(lang, "common.error") : rt(lang, "common.loading")} />
  ) : page === "overview" ? (
    <div className="r-print-page flex flex-col gap-3">
      <div className="hidden items-baseline justify-between print:flex">
        <p className="text-xl font-bold">Obhoy Radar · {rt(lang, "nav.overview")}</p>
        <p className="text-sm text-t-ink-2">
          {deskDateTime(lang, now)}
          {o.demo ? ` · ${rt(lang, "common.demoData")}` : ""}
        </p>
      </div>
      <TopCards lang={lang} o={o} />
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1.78fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <div className="lg:row-span-2 lg:flex lg:flex-col [&>*]:lg:flex-1">
          <DistrictTiles lang={lang} o={o} division={division} setDivision={chooseDivision} selected={shownDistrict?.id ?? null} onSelect={setSelected} />
        </div>
        <SupportList lang={lang} o={o} onSelect={openDistrict} />
        {shownDistrict ? (
          <DistrictCard
            key={shownDistrict.id}
            lang={lang}
            token={session.token}
            o={o}
            district={shownDistrict}
            added={plan[shownDistrict.id] ?? 0}
            setAdded={(n) => setPlan((p) => ({ ...p, [shownDistrict.id]: n }))}
            onAllHospitals={() => {
              setHospitalDistrict(shownDistrict.id);
              go("hospitals");
            }}
            onOpenPlan={() => go("plan")}
            now={now}
          />
        ) : (
          <div />
        )}
        <div className="lg:col-span-2">
          <UnplacedPanel lang={lang} o={o} division={division} />
        </div>
      </div>
      {/* On screen the DEMO DATA chip says this; on paper this line does. */}
      {o.demo ? <p className="hidden text-xs text-t-ink-3 print:block">{rt(lang, "foot.demo")}</p> : null}
    </div>
  ) : page === "map" ? (
    <CountryMap lang={lang} o={o} onOpenDistrict={openDistrict} hospitals={hospitals} live={live} />
  ) : page === "forecast" ? (
    <ForecastPage lang={lang} />
  ) : page === "hospitals" ? (
    <HospitalsPage lang={lang} o={o} hospitals={hospitals} district={hospitalDistrict} setDistrict={setHospitalDistrict} now={now} />
  ) : page === "plan" ? (
    <PlanPage lang={lang} o={o} plan={plan} setPlan={setPlan} />
  ) : (
    <SettingsPage lang={lang} setLang={setLang} name={displayName} demo={o.demo} onSignOut={() => signOut()} />
  );

  return (
    <div lang={lang} className={`flex min-h-dvh gap-[18px] p-3.5 text-t-ink print:block print:p-0 ${fits ? "lg:h-dvh lg:min-h-[720px]" : ""}`}>
      <aside
        className={`r-noprint t-panel fixed inset-y-3.5 left-3.5 z-[1100] w-[228px] flex-col justify-between p-3 lg:sticky lg:top-3.5 lg:z-auto lg:flex lg:h-[calc(100dvh-28px)] ${menuOpen ? "flex bg-white" : "hidden"}`}
      >
        <div className="flex flex-col gap-6">
          <div className="flex items-center gap-2 px-2 pt-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/obhoy-logo.svg" alt="" width={30} height={30} className="h-[30px] w-[30px]" />
            <p className="text-[22px] font-bold tracking-tight text-t-ink">
              Obhoy <span className="text-sm font-medium text-t-wine">{rt(lang, "app.name")}</span>
            </p>
          </div>
          <nav aria-label="Radar" className="flex flex-col gap-1">
            {(["overview", "map", "forecast", "hospitals", "plan"] as const).map(navButton)}
          </nav>
        </div>
        <div className="flex flex-col gap-3">
          <nav aria-label={rt(lang, "nav.settings")} className="flex flex-col">
            {navButton("settings")}
          </nav>
          <div className="rounded-[4px] border border-t-line bg-white/70 px-4 py-3">
            <p className="text-sm font-semibold leading-tight text-t-ink">{rt(lang, "desk.title")}</p>
            <p className="mt-1 text-xs text-t-ink-2">{rt(lang, "desk.planner", { name: displayName })}</p>
            <button type="button" onClick={() => signOut()} className="mt-1 text-xs font-semibold text-t-wine hover:underline">
              {rt(lang, "common.signOut")}
            </button>
          </div>
        </div>
      </aside>
      {menuOpen ? <button type="button" aria-label={rt(lang, "common.close")} onClick={() => setMenuOpen(false)} className="fixed inset-0 z-[1050] bg-black/20 lg:hidden" /> : null}

      <div className="flex min-w-0 flex-1 flex-col gap-3 lg:min-h-0">
        <header className="r-noprint t-panel flex flex-wrap items-center gap-x-5 gap-y-2 px-6 py-2.5">
          <button type="button" onClick={() => setMenuOpen(true)} aria-label={rt(lang, "common.menu")} className="-ml-2 flex h-10 w-10 items-center justify-center rounded-[4px] text-t-ink-2 hover:bg-t-hover lg:hidden">
            <MenuIcon />
          </button>
          <h1 className="text-2xl font-bold text-t-ink">{rt(lang, TITLE[page])}</h1>
          <span className={`flex items-center gap-1.5 text-[15px] font-semibold ${online ? "text-t-green" : "text-t-amber"}`} role="status">
            <span className={`h-2.5 w-2.5 rounded-full ${online ? "bg-t-green" : "bg-t-amber"}`} aria-hidden />
            {online ? rt(lang, "common.live") : rt(lang, "common.reconnecting")}
          </span>
          <span className="hidden text-[15px] text-t-ink-2 sm:inline">{deskDateTime(lang, now)}</span>
          {o?.demo ? <span className="rounded-[3px] bg-t-hover px-2 py-1 text-[11px] font-semibold uppercase tracking-wide text-t-ink-2">{rt(lang, "common.demoData")}</span> : null}
          <div className="ml-auto flex items-center gap-4">
            {o ? <Search lang={lang} o={o} token={session.token} hospitals={hospitals} setHospitals={setHospitals} onDistrict={openDistrict} /> : null}
            <LangSwitch lang={lang} setLang={setLang} />
            <button
              type="button"
              onClick={() => {
                setBell(0);
                go("overview");
                setTimeout(() => document.getElementById("unplaced")?.scrollIntoView({ behavior: "smooth", block: "center" }), 100);
              }}
              aria-label={rt(lang, "top.bell", { n: bell })}
              className="relative flex h-11 w-11 items-center justify-center rounded-[4px] bg-t-hover text-t-ink-2 hover:text-t-ink"
            >
              <BellIcon />
              {bell > 0 ? (
                <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-t-wine px-1 text-[11px] font-bold text-white ring-2 ring-white">{bell}</span>
              ) : null}
            </button>
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-t-hover text-sm font-semibold text-t-ink" title={displayName} aria-label={displayName}>
              {initials(displayName)}
            </span>
          </div>
        </header>

        <div className="r-noprint flex flex-wrap items-center gap-x-7 gap-y-2 px-1">
          <div className="flex items-end gap-7" role="tablist" aria-label="Radar">
            <span role="tab" aria-selected className="border-b-2 border-t-ink pb-1.5 text-[17px] font-semibold text-t-ink">
              {rt(lang, "tab.icu")}
            </span>
            {(["tab.doctors", "tab.ambulances"] as const).map((k) => (
              <span key={k} role="tab" aria-selected={false} aria-disabled className="pb-1.5 text-[17px] text-t-ink-3">
                {rt(lang, k)} <span className="ml-1 text-[11px]">{rt(lang, "common.soon")}</span>
              </span>
            ))}
          </div>
          <div className="ml-auto flex items-center gap-2">
            <button type="button" onClick={printOverview} className="h-9 rounded-[4px] border border-t-line bg-white px-3 text-[15px] font-medium text-t-ink hover:bg-t-hover">
              {rt(lang, "act.print")}
            </button>
            <button type="button" onClick={() => setMassOpen(true)} disabled={!o} className="flex h-9 items-center gap-2 rounded-[4px] border border-t-red bg-white px-3 text-[15px] font-medium text-t-red hover:bg-t-red-soft">
              <AlertIcon />
              {rt(lang, "act.mass")}
            </button>
          </div>
        </div>

        {o?.massCasualty.map((a) => {
          const d = districtsById.get(a.districtId);
          return (
            <section key={a.id} role="alert" className="r-noprint t-panel flex flex-wrap items-center gap-x-4 gap-y-1 border-t-red px-5 py-2.5">
              <p className="text-[15px] font-bold text-t-red">{rt(lang, "mass.active", { name: d ? nameOf(lang, d) : a.districtId })}</p>
              <p className="min-w-0 flex-1 text-[14px] text-t-ink">
                {a.note} <span className="text-t-ink-3">· {rt(lang, "mass.raised", { time: timeOfDay12(lang, a.createdAt) })}</span>
                {a.nearby.length ? (
                  <span className="block text-[13px] text-t-ink-2">
                    {a.nearby
                      .slice(0, 5)
                      .map((n) => `${nameOf(lang, n)} ${rt(lang, "mass.free", { n: n.icuFree })}`)
                      .join(" · ")}
                  </span>
                ) : null}
              </p>
              <button
                type="button"
                onClick={() => void api.endMassCasualty(session.token, a.id).then(() => reload.current(), () => undefined)}
                className="h-8 rounded-[4px] border border-t-line bg-white px-3 text-sm font-semibold text-t-ink hover:bg-t-hover"
              >
                {rt(lang, "mass.end")}
              </button>
            </section>
          );
        })}

        <main className="min-w-0 flex-1 lg:min-h-0">{content}</main>
      </div>

      {massOpen && o ? <MassCasualty lang={lang} o={o} token={session.token} onClose={() => setMassOpen(false)} onSent={() => reload.current()} /> : null}
    </div>
  );
}

// ---------------------------------------------------------------- search

function Search({
  lang,
  o,
  token,
  hospitals,
  setHospitals,
  onDistrict,
}: {
  lang: Lang;
  o: api.Overview;
  token: string;
  hospitals: api.RadarHospital[] | null;
  setHospitals: (h: api.RadarHospital[]) => void;
  onDistrict: (id: string) => void;
}) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const needle = q.trim().toLowerCase();
  const matches = !needle
    ? []
    : [
        ...o.districts
          .filter((d) => d.nameEn.toLowerCase().includes(needle) || d.nameBn.includes(q.trim()))
          .slice(0, 5)
          .map((d) => ({ key: `d:${d.id}`, label: nameOf(lang, d), kind: rt(lang, "top.district"), districtId: d.id })),
        ...(hospitals ?? [])
          .filter((h) => h.nameEn.toLowerCase().includes(needle) || h.nameBn.includes(q.trim()))
          .slice(0, 5)
          .map((h) => {
            const d = o.districts.find((x) => x.id === h.districtId);
            return { key: `h:${h.id}`, label: `${nameOf(lang, h)}${d ? `, ${nameOf(lang, d)}` : ""}`, kind: rt(lang, "top.hospital"), districtId: h.districtId };
          }),
      ];
  const pickIt = (districtId: string) => {
    onDistrict(districtId);
    setQ("");
    setOpen(false);
  };
  return (
    <div className="relative hidden xl:block">
      <label className="flex h-10 w-[300px] items-center gap-2 rounded-[4px] bg-t-hover px-3 text-t-ink-3">
        <SearchIcon />
        <span className="sr-only">{rt(lang, "top.search")}</span>
        <input
          type="search"
          value={q}
          placeholder={rt(lang, "top.search")}
          onFocus={() => {
            setOpen(true);
            if (!hospitals) void api.getHospitals(token).then((r) => setHospitals(r.hospitals), () => undefined);
          }}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && matches[0]) pickIt(matches[0].districtId);
            if (e.key === "Escape") setOpen(false);
          }}
          className="h-full min-w-0 flex-1 bg-transparent text-[15px] text-t-ink outline-none placeholder:text-t-ink-3"
        />
      </label>
      {open && needle ? (
        <ul className="absolute left-0 right-0 top-11 z-[1200] max-h-[320px] overflow-auto rounded-[4px] border border-t-line bg-white py-1 shadow-lg" role="listbox">
          {matches.length ? (
            matches.map((m) => (
              <li key={m.key} role="option" aria-selected={false}>
                <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => pickIt(m.districtId)} className="flex w-full items-baseline justify-between gap-3 px-3 py-2 text-left text-[14px] hover:bg-t-hover">
                  <span className="truncate text-t-ink">{m.label}</span>
                  <span className="shrink-0 text-xs text-t-ink-3">{m.kind}</span>
                </button>
              </li>
            ))
          ) : (
            <li className="px-3 py-2 text-[14px] text-t-ink-2">{rt(lang, "top.noMatch")}</li>
          )}
        </ul>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------- mass casualty

function MassCasualty({ lang, o, token, onClose, onSent }: { lang: Lang; o: api.Overview; token: string; onClose: () => void; onSent: () => void }) {
  const [districtId, setDistrictId] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [done, setDone] = useState<{ desksRung: number; nearby: api.Nearby[] } | null>(null);
  const first = useRef<HTMLSelectElement>(null);
  // Focus once on opening. The page re-renders every few seconds (clock, live
  // updates), so this must not run again and pull focus away from the note.
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    first.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close.current();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const d = o.districts.find((x) => x.id === districtId);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(false);
    try {
      const r = await api.raiseMassCasualty(token, districtId, note.trim());
      setDone({ desksRung: r.desksRung, nearby: r.nearby });
      onSent();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[1300] flex items-center justify-center bg-black/25 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal aria-labelledby="mass-title" className="t-panel w-full max-w-[480px] bg-white p-6">
        <h2 id="mass-title" className="flex items-center gap-2 text-xl font-bold text-t-red">
          <AlertIcon /> {rt(lang, "mass.title")}
        </h2>
        {done && d ? (
          <div className="mt-3 flex flex-col gap-3">
            <p role="status" className="text-[15px] font-semibold text-t-ink">
              {rt(lang, "mass.sent", { n: done.desksRung, name: nameOf(lang, d) })}
            </p>
            <h3 className="text-sm font-semibold text-t-ink-2">{rt(lang, "mass.nearby", { name: nameOf(lang, d) })}</h3>
            <ul className="flex flex-col divide-y divide-t-line rounded-[4px] border border-t-line">
              {done.nearby.map((n) => (
                <li key={n.districtId} className="flex items-baseline justify-between px-3 py-2 text-[14px]">
                  <span className="text-t-ink">
                    {nameOf(lang, n)} <span className="text-xs text-t-ink-3">{n.km ? rt(lang, "common.km", { n: n.km }) : ""}</span>
                  </span>
                  <span className={`tabular-nums ${n.icuFree === 0 ? "text-r-rose" : "text-t-ink"}`}>{rt(lang, "mass.free", { n: n.icuFree })}</span>
                </li>
              ))}
            </ul>
            <button type="button" onClick={onClose} className="h-11 self-end rounded-[4px] border border-t-line bg-white px-5 font-semibold text-t-ink hover:bg-t-hover">
              {rt(lang, "common.close")}
            </button>
          </div>
        ) : (
          <form onSubmit={send} className="mt-2 flex flex-col gap-3">
            <p className="text-[14px] text-t-ink-2">{rt(lang, "mass.intro")}</p>
            <label className="flex flex-col gap-1 text-sm font-semibold text-t-ink-2">
              {rt(lang, "mass.district")}
              <select ref={first} required value={districtId} onChange={(e) => setDistrictId(e.target.value)} className="h-11 rounded-[4px] border border-t-line bg-white px-3 text-base font-normal text-t-ink">
                <option value="" disabled>
                  {rt(lang, "mass.pick")}
                </option>
                {o.divisions.map((v) => (
                  <optgroup key={v.id} label={rt(lang, "tiles.division", { name: nameOf(lang, v) })}>
                    {o.districts
                      .filter((x) => x.divisionId === v.id)
                      .sort((a, b) => nameOf(lang, a).localeCompare(nameOf(lang, b)))
                      .map((x) => (
                        <option key={x.id} value={x.id}>
                          {nameOf(lang, x)}
                        </option>
                      ))}
                  </optgroup>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-sm font-semibold text-t-ink-2">
              {rt(lang, "mass.note")}
              <textarea
                required
                maxLength={200}
                rows={3}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={rt(lang, "mass.notePh")}
                className="rounded-[4px] border border-t-line bg-white px-3 py-2 text-base font-normal text-t-ink outline-none focus:border-t-ink-2"
              />
            </label>
            {error ? (
              <p role="alert" className="text-sm text-t-red">
                {rt(lang, "mass.failed")}
              </p>
            ) : null}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={onClose} className="h-11 rounded-[4px] border border-t-line bg-white px-4 font-semibold text-t-ink hover:bg-t-hover">
                {rt(lang, "common.cancel")}
              </button>
              <button type="submit" disabled={busy || !districtId || !note.trim()} aria-busy={busy} className="h-11 rounded-[4px] bg-t-red px-4 font-semibold text-white hover:brightness-110 disabled:opacity-50">
                {rt(lang, "mass.go")}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- sign-in

function SignIn({ lang, onSignedIn, note }: { lang: Lang; onSignedIn: (s: api.Session) => void; note?: string | null }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(note ?? null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const s = await api.signIn(email.trim(), password);
      // Radar is for planners only (the ADMIN role); a desk login is refused here.
      if (s.user.role !== "ADMIN") {
        setError(rt(lang, "signin.staff"));
        return;
      }
      onSignedIn(s);
    } catch (err) {
      if (err instanceof api.ApiError && err.status === 429) {
        const seconds = Number(err.body.retryAfterSeconds);
        setError(rt(lang, "signin.tooMany", { n: Number.isFinite(seconds) ? Math.max(1, Math.ceil(seconds / 60)) : 15 }));
      } else if (err instanceof api.ApiError) setError(rt(lang, "signin.wrong"));
      else setError(rt(lang, "signin.offline"));
    } finally {
      setBusy(false);
    }
  }

  const input = "h-12 rounded-[4px] border border-t-line bg-white px-3 text-base font-normal text-t-ink outline-none focus:border-t-ink-2";
  return (
    <form onSubmit={submit} className="t-panel mx-auto mt-16 flex w-full max-w-[420px] flex-col gap-3 bg-white/90 p-6">
      <h1 className="text-2xl font-bold leading-tight text-t-ink">{rt(lang, "signin.title")}</h1>
      <p className="text-sm text-t-ink-2">{rt(lang, "signin.note")}</p>
      <label className="flex flex-col gap-1 text-sm font-semibold text-t-ink-2">
        {rt(lang, "signin.email")}
        <input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} className={input} />
      </label>
      <label className="flex flex-col gap-1 text-sm font-semibold text-t-ink-2">
        {rt(lang, "signin.password")}
        <input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} className={input} />
      </label>
      {error ? (
        <p role="alert" className="rounded-[4px] border border-t-line bg-t-hover px-3 py-2 text-sm text-t-ink">
          {error}
        </p>
      ) : null}
      <button type="submit" disabled={busy} aria-busy={busy} className="h-12 rounded-[4px] bg-t-wine text-base font-semibold text-white hover:brightness-110 disabled:opacity-50">
        {rt(lang, "signin.go")}
      </button>
    </form>
  );
}
