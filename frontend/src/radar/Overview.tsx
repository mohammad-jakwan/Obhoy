"use client";
// Radar's overview, as in radar-overview-FINAL.png: three cards, the district
// tiles of one division, where to add support, the open district with a small
// "Plan a fix", and the emergencies Obhoy couldn't place.
import { useEffect, useState } from "react";
import type { EmergencyType, Lang } from "@/help/texts";
import * as api from "./api";
import { planDistrict, planNational } from "./plan";
import { STEP_FILL, ago, clock12, num, rt, shortWord, stepOf, timeOfDay, type Step } from "./texts";
import { TILE_GRID } from "./tiles";

export const PANEL = "t-panel";
const LINK = "text-sm font-semibold text-t-wine hover:underline";

export const nameOf = (lang: Lang, x: { nameBn: string; nameEn: string }) => (lang === "bn" ? x.nameBn : x.nameEn);
export const pct = (x: number | null) => (x == null ? 0 : Math.round(x * 100));

/** "▲9 on last week" / "▼1 on last week" / "same as last week". */
export function change(lang: Lang, now: number, before: number | null): string | null {
  if (before == null) return null;
  const d = now - before;
  if (d === 0) return rt(lang, "card.sameAsLastWeek");
  return `${d > 0 ? "▲" : "▼"}${rt(lang, "card.onLastWeek", { n: Math.abs(d) })}`;
}

export function StepSwatch({ step, className = "h-3 w-3" }: { step: Step; className?: string }) {
  return step === "none" ? (
    <span className={`r-hatch inline-block shrink-0 rounded-[2px] border border-t-line ${className}`} aria-hidden />
  ) : (
    <span className={`inline-block shrink-0 rounded-[2px] ${className}`} style={{ background: STEP_FILL[step] }} aria-hidden />
  );
}

export function Legend({ lang, vertical = false }: { lang: Lang; vertical?: boolean }) {
  const items: [Step, string][] = [
    ["s0", rt(lang, "legend.0")],
    ["s1", rt(lang, "legend.1")],
    ["s5", rt(lang, "legend.5")],
    ["s8", rt(lang, "legend.8")],
    ["none", rt(lang, "legend.none")],
  ];
  return (
    <ul className={`flex text-xs text-t-ink-2 ${vertical ? "flex-col gap-2" : "flex-wrap items-center gap-x-4 gap-y-1"}`} aria-label={rt(lang, "legend.title")}>
      {items.map(([s, label]) => (
        <li key={s} className="flex items-center gap-1.5">
          <StepSwatch step={s} />
          {label}
        </li>
      ))}
      <li className="flex items-center gap-1.5">
        <span className="h-2 w-2 rounded-full bg-r-rose" aria-hidden />
        {rt(lang, "legend.full")}
      </li>
    </ul>
  );
}

// ---------------------------------------------------------------- the three cards

function Sparkline({ lang, points }: { lang: Lang; points: number[] }) {
  const w = 108;
  const h = 26;
  const max = Math.max(...points, 1);
  // The line spans its own range, so a change of a few beds still shows.
  const min = Math.min(...points);
  const xy = points.map((p, i) => [(i / Math.max(1, points.length - 1)) * w, h - ((p - min) / Math.max(1, max - min)) * h] as const);
  const last = xy[xy.length - 1]!;
  return (
    <figure className="flex flex-col items-end" aria-label={rt(lang, "card.trend", { list: points.map((p) => num(lang, p)).join(", ") })}>
      <svg width={w + 8} height={h + 8} viewBox={`-4 -4 ${w + 8} ${h + 8}`} aria-hidden>
        <polyline points={xy.map(([x, y]) => `${x},${y}`).join(" ")} fill="none" stroke="#a4505a" strokeOpacity={0.75} strokeWidth={1.5} />
        <circle cx={last[0]} cy={last[1]} r={3} fill="#a4505a" />
      </svg>
      <figcaption className="mt-1 flex w-full justify-between gap-6 text-[11px] text-t-ink-3">
        <span>{rt(lang, "card.weeksAgo")}</span>
        <span>{rt(lang, "card.now")}</span>
      </figcaption>
    </figure>
  );
}

const COVERAGE_TEXT: Record<api.Coverage, string> = { high: "text-r-sage", medium: "text-r-sand", low: "text-r-rose" };

export function TopCards({ lang, o }: { lang: Lang; o: api.Overview }) {
  const cov = o.coverage;
  return (
    <div className="grid gap-3.5 md:grid-cols-2 xl:grid-cols-[1.5fr_1fr_1fr_1fr]">
      <section className={`${PANEL} flex items-end justify-between gap-3 px-5 py-4`}>
        <div>
          <h2 className="text-[15px] font-medium text-t-ink-2">{rt(lang, "card.short")}</h2>
          <p className="mt-2 flex items-baseline gap-2">
            <span className="text-[38px] font-bold leading-none tabular-nums text-r-rose">{num(lang, o.national.short)}</span>
            <span className="text-sm text-t-ink-2">{change(lang, o.national.short, o.national.shortLastWeek)}</span>
          </p>
        </div>
        <Sparkline lang={lang} points={o.national.trend.map((t) => t.short)} />
      </section>
      <section className={`${PANEL} px-5 py-4`}>
        <h2 className="text-[15px] font-medium text-t-ink-2">{rt(lang, "card.coverage")}</h2>
        <div className="mt-2 flex items-center gap-3" title={rt(lang, "cov.explain")}>
          <span className={`text-[34px] font-bold leading-none ${COVERAGE_TEXT[cov.band]}`}>{rt(lang, `cov.${cov.band}`)}</span>
          <span className="text-[13px] leading-snug text-t-ink-2">
            <span className="block font-medium text-t-ink">{rt(lang, "cov.reporting", { r: cov.reporting, t: cov.hospitals })}</span>
            {rt(lang, "cov.detail", { pct: cov.hospitals ? Math.round((cov.reporting / cov.hospitals) * 100) : 0, time: cov.updatedAt ? timeOfDay12(lang, cov.updatedAt) : "—" })}
          </span>
        </div>
      </section>
      <section className={`${PANEL} px-5 py-4`}>
        <h2 className="text-[15px] font-medium text-t-ink-2">{rt(lang, "card.unplaced")}</h2>
        <p className="mt-2 flex items-baseline gap-2">
          <span className="text-[38px] font-bold leading-none tabular-nums text-t-ink">{num(lang, o.unplaced.total7)}</span>
          <span className="text-sm text-t-ink-2">{change(lang, o.unplaced.total7, o.unplaced.totalPrev7)}</span>
        </p>
      </section>
      {o.calm ? (
        <section className={`${PANEL} px-5 py-4`} title={rt(lang, "card.calmWhy")}>
          <h2 className="text-[15px] font-medium text-t-ink-2">{rt(lang, "card.calm")}</h2>
          {o.calm.available ? (
            <>
              <p className="mt-2 flex items-baseline gap-2">
                <span className="text-[38px] font-bold leading-none tabular-nums text-r-sage">{num(lang, o.calm.total7)}</span>
                <span className="text-sm text-t-ink-2">{change(lang, o.calm.total7, o.calm.totalPrev7)}</span>
              </p>
              <p className="mt-1 text-[13px] text-t-ink-2">{rt(lang, "card.calmSplit", { h: o.calm.helpline7, c: o.calm.clinic7 })}</p>
            </>
          ) : (
            <p className="mt-2 text-[13px] text-t-ink-2">{rt(lang, "card.calmNotReady")}</p>
          )}
        </section>
      ) : null}
    </div>
  );
}

/** 4:45 PM ("বিকাল ৪:৪৫" in Bangla), Dhaka time: the desk's shared clock12. */
export function timeOfDay12(lang: Lang, iso: string): string {
  return clock12(lang, new Date(iso));
}

// ---------------------------------------------------------------- district tiles

export function DistrictTiles({
  lang,
  o,
  division,
  setDivision,
  selected,
  onSelect,
}: {
  lang: Lang;
  o: api.Overview;
  division: string;
  setDivision: (id: string) => void;
  selected: string | null;
  onSelect: (id: string) => void;
}) {
  const [sources, setSources] = useState(false);
  const grid = TILE_GRID[division];
  const byId = new Map(o.districts.map((d) => [d.id, d]));
  const alerted = new Set(o.massCasualty.map((a) => a.districtId));
  const div = o.divisions.find((v) => v.id === division);
  return (
    <section className={`${PANEL} flex min-w-0 flex-col p-5`} aria-labelledby="tiles-title">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="tiles-title" className="text-[19px] font-semibold text-t-ink">
          {rt(lang, "tiles.title")}
        </h2>
        <label className="r-noprint">
          <span className="sr-only">{rt(lang, "tiles.pick")}</span>
          <select
            value={division}
            onChange={(e) => setDivision(e.target.value)}
            className="h-9 rounded-[4px] border border-t-line bg-white px-3 text-sm font-medium text-t-ink"
          >
            {o.divisions.map((v) => (
              <option key={v.id} value={v.id}>
                {rt(lang, "tiles.division", { name: nameOf(lang, v) })}
              </option>
            ))}
          </select>
        </label>
        <p className="hidden text-sm font-medium text-t-ink print:block">{div ? rt(lang, "tiles.division", { name: nameOf(lang, div) }) : ""}</p>
      </div>

      {grid ? (
        <div className="mx-auto mt-4 grid w-full max-w-[440px] gap-2" style={{ gridTemplateColumns: `repeat(${grid.cols}, minmax(0, 1fr))` }}>
          {Object.entries(grid.cells).map(([id, [row, col]]) => {
            const d = byId.get(id);
            if (!d) return null;
            const step = stepOf(d.short, d.noData);
            const full = (d.occupancy ?? 0) >= 0.9 && !d.noData;
            const trend = d.noData || d.shortLastWeek == null || d.shortLastWeek === d.short ? null : d.short - d.shortLastWeek;
            const on = selected === id;
            const mass = alerted.has(id);
            const extra = [full ? rt(lang, "tiles.full") : "", trend ? rt(lang, trend > 0 ? "tiles.up" : "tiles.down", { n: Math.abs(trend) }) : "", mass ? rt(lang, "tiles.mass") : ""]
              .filter(Boolean)
              .join(". ");
            return (
              <button
                key={id}
                type="button"
                onClick={() => onSelect(id)}
                aria-pressed={on}
                aria-label={rt(lang, "tiles.label", { name: nameOf(lang, d), short: d.noData ? rt(lang, "tiles.noData") : `${num(lang, d.short)} ${shortWord(lang, d.short)}`, extra })}
                style={{ gridRow: row + 1, gridColumn: col + 1, ...(step === "none" ? {} : { background: STEP_FILL[step] }) }}
                className={`relative flex h-[80px] min-w-0 flex-col items-start rounded-[4px] px-3 py-2 text-left focus-visible:ring-2 focus-visible:ring-t-ink-2 ${
                  step === "none" ? "r-hatch" : ""
                } ${on ? "ring-2 ring-t-wine ring-offset-0" : ""} ${mass ? "outline-2 outline-dashed outline-offset-2 outline-t-red" : "outline-none"}`}
              >
                <span className="w-full truncate pr-3 text-[14px] font-semibold text-t-ink">{nameOf(lang, d)}</span>
                {full ? <span className="absolute right-2.5 top-3 h-2 w-2 rounded-full bg-r-rose" aria-hidden /> : null}
                {d.noData ? (
                  <>
                    <span className="mt-0.5 text-[14px] font-medium text-t-ink-2">{rt(lang, "tiles.noData")}</span>
                    <span className="text-[10.5px] leading-tight text-t-ink-3">{rt(lang, "tiles.noDataNote")}</span>
                  </>
                ) : (
                  <>
                    <span className="mt-0.5 flex items-baseline gap-1.5">
                      <span className="text-[22px] font-bold leading-none tabular-nums text-t-ink">{num(lang, d.short)}</span>
                      <span className="text-[12.5px] text-t-ink">{shortWord(lang, d.short)}</span>
                    </span>
                    {trend ? <span className="mt-0.5 text-[10.5px] text-t-ink-2">{rt(lang, trend > 0 ? "tiles.up" : "tiles.down", { n: Math.abs(trend) })}</span> : null}
                  </>
                )}
              </button>
            );
          })}
        </div>
      ) : null}

      <div className="mt-4">
        <Legend lang={lang} />
      </div>
      <div className="mt-auto pt-4 text-xs text-t-ink-3">
        <p>
          ⓘ {rt(lang, "foot.formula")}{" "}
          <button type="button" onClick={() => setSources((s) => !s)} aria-expanded={sources} className="r-noprint underline underline-offset-2 hover:text-t-ink">
            {rt(lang, "foot.sources")}
          </button>
        </p>
        {sources ? <p className="mt-1 max-w-[70ch] leading-relaxed">{rt(lang, "foot.sourcesText")}</p> : null}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- where to add support

export function SupportList({ lang, o, onSelect }: { lang: Lang; o: api.Overview; onSelect: (id: string) => void }) {
  const byId = new Map(o.districts.map((d) => [d.id, d]));
  return (
    <section className={`${PANEL} min-w-0 p-5`} aria-labelledby="support-title">
      <h2 id="support-title" className="text-[19px] font-semibold text-t-ink">
        {rt(lang, "support.title")}
      </h2>
      {o.support.length ? (
        <ol className="mt-2 flex flex-col">
          {o.support.slice(0, 4).map((s, i) => {
            const d = byId.get(s.districtId)!;
            const to = s.sendTo ? byId.get(s.sendTo.districtId) : null;
            return (
              <li key={s.districtId} className="border-b border-t-line last:border-0">
                <button type="button" onClick={() => onSelect(s.districtId)} className="flex w-full gap-3 py-1.5 text-left leading-snug hover:bg-t-hover/50">
                  <span className="w-3 pt-0.5 text-sm tabular-nums text-t-ink-3">{num(lang, i + 1)}</span>
                  <span className="min-w-0">
                    <span className="block text-[15px] font-semibold text-t-ink">{nameOf(lang, d)}</span>
                    <span className="block text-[13px] text-t-ink">
                      {s.add === 1 ? rt(lang, "support.add1", { w: s.weeks }) : rt(lang, "support.add", { n: s.add, w: s.weeks })}
                    </span>
                    {to && s.sendTo ? <span className="block text-xs text-t-ink-3">{rt(lang, "support.send", { name: nameOf(lang, to), n: s.sendTo.spare })}</span> : null}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="mt-3 text-[15px] text-t-ink-2">{rt(lang, "support.none")}</p>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- the open district and "Plan a fix"

const BADGE: Record<Step, string> = { none: "bg-t-hover text-t-ink-2", s0: "bg-t-hover text-t-ink-2", s1: "bg-[#f1ead0] text-r-sand", s5: "bg-[#e7d1a6] text-[#7a5a22]", s8: "bg-[#dcb0b5] text-[#7c2f3a]" };

export function Stepper({ lang, value, onChange, label }: { lang: Lang; value: number; onChange: (n: number) => void; label: string }) {
  const btn = "flex h-9 w-9 items-center justify-center text-lg text-t-ink-2 hover:bg-t-hover disabled:opacity-40";
  return (
    <div className="flex items-center rounded-[4px] border border-t-line bg-white" role="group" aria-label={label}>
      <button type="button" className={btn} disabled={value <= 0} onClick={() => onChange(Math.max(0, value - 1))} aria-label={rt(lang, "plan.less")}>
        −
      </button>
      <span className="min-w-10 text-center text-[15px] font-bold tabular-nums text-t-ink" aria-live="polite">
        +{num(lang, value)}
      </span>
      <button type="button" className={btn} disabled={value >= 200} onClick={() => onChange(Math.min(200, value + 1))} aria-label={rt(lang, "plan.more")}>
        +
      </button>
    </div>
  );
}

export function DistrictCard({
  lang,
  token,
  o,
  district,
  added,
  setAdded,
  onAllHospitals,
  onOpenPlan,
  now,
}: {
  lang: Lang;
  token: string;
  o: api.Overview;
  district: api.District;
  added: number;
  setAdded: (n: number) => void;
  onAllHospitals: () => void;
  onOpenPlan: () => void;
  now: number;
}) {
  const [list, setList] = useState<{ id: string; rows: api.RadarHospital[] } | null>(null);
  const refresh = `${district.id}|${district.icuFree}|${district.reporting}`;
  useEffect(() => {
    let alive = true;
    api.getDistrictHospitals(token, district.id).then(
      (r) => alive && setList({ id: district.id, rows: r.hospitals }),
      () => alive && setList({ id: district.id, rows: [] }),
    );
    return () => {
      alive = false;
    };
    // Fetched again when the district or its beds change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, refresh]);
  const rows = list?.id === district.id ? list.rows : null;
  const step = stepOf(district.short, district.noData);
  const name = nameOf(lang, district);
  const plan = planDistrict(district, added);
  const nationalAfter = planNational(o.national.short, o.districts, { [district.id]: added });

  return (
    <section className={`${PANEL} flex min-w-0 flex-col p-5`} aria-labelledby="district-title">
      <div className="flex items-start justify-between gap-2">
        <h2 id="district-title" className="text-[19px] font-semibold leading-tight text-t-ink">
          {rt(lang, "district.title", { name })}
        </h2>
        {!district.noData ? (
          <span className={`shrink-0 rounded-[3px] px-2 py-0.5 text-xs font-semibold ${BADGE[step]}`}>
            {district.short === 0 ? rt(lang, "district.badge0") : district.short === 1 ? rt(lang, "district.badge1") : rt(lang, "district.badge", { n: district.short })}
          </span>
        ) : null}
      </div>
      <p className="mt-1 text-[13px] text-t-ink-2">
        {district.noData
          ? rt(lang, "tiles.noDataNote")
          : [rt(lang, "district.stats", { need: district.need, free: district.icuFree }), district.icuBeds ? rt(lang, "district.full", { pct: pct(district.occupancy) }) : null].filter(Boolean).join(" · ")}
      </p>

      <ul className="mt-2.5 flex flex-col gap-1 text-[14px]">
        {rows === null ? (
          <li className="text-t-ink-3">{rt(lang, "common.loading")}</li>
        ) : rows.length ? (
          rows.slice(0, 3).map((h) => (
            <li key={h.id} className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 truncate text-t-ink" title={h.updatedAt ? ago(lang, h.updatedAt, now) : undefined}>
                {nameOf(lang, h)}
                {h.demo ? <span className="ml-1.5 text-[10px] font-semibold uppercase text-t-ink-3">{rt(lang, "hosp.demo")}</span> : null}
              </span>
              <span className={`shrink-0 text-[13px] tabular-nums ${h.icuBeds && h.icuFree === 0 ? "text-r-rose" : "text-t-ink-2"}`}>
                {h.icuBeds ? rt(lang, "district.freeOf", { free: h.icuFree, total: h.icuBeds }) : rt(lang, "district.noIcu")}
              </span>
            </li>
          ))
        ) : (
          <li className="text-t-ink-2">{rt(lang, "district.none")}</li>
        )}
      </ul>
      {rows && rows.length > 3 ? (
        <button type="button" onClick={onAllHospitals} className={`${LINK} r-noprint mt-2 self-start`}>
          {rt(lang, "district.all", { n: rows.length })} →
        </button>
      ) : null}

      <div className="mt-2.5 rounded-[4px] bg-t-hover/80 p-3">
        <div className="flex items-center justify-between">
          <h3 className="text-[15px] font-semibold text-t-ink">{rt(lang, "plan.title")}</h3>
          <button type="button" onClick={onOpenPlan} className={`${LINK} r-noprint`}>
            {rt(lang, "plan.open")} →
          </button>
        </div>
        {district.noData ? (
          <p className="mt-2 text-[13px] text-t-ink-2">{rt(lang, "district.noData")}</p>
        ) : (
          <>
            <div className="mt-2 flex items-center gap-3">
              <Stepper lang={lang} value={added} onChange={setAdded} label={rt(lang, "plan.bedsIn", { name })} />
              <span className="text-[13px] text-t-ink-2">{rt(lang, "plan.bedsIn", { name })}</span>
            </div>
            <p className="mt-2 text-[13px] font-semibold text-t-ink">
              {rt(lang, "plan.result", { name, a: district.short, b: plan.shortAfter, c: o.national.short, d: nationalAfter })}
            </p>
            <p className="text-[13px] text-t-ink-2">
              {plan.unplacedAfter != null && district.unplaced7 != null
                ? rt(lang, "plan.unplaced", { name, a: district.unplaced7, b: plan.unplacedAfter })
                : rt(lang, "plan.unplacedFew", { name })}
            </p>
          </>
        )}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- couldn't place

const DONUT = ["#a86a74", "#d3a2aa", "#e8c9ce", "#f0dde0", "#e6e9ed"];

export function UnplacedPanel({ lang, o, division }: { lang: Lang; o: api.Overview; division: string }) {
  const div = o.divisions.find((v) => v.id === division);
  if (!div) return null;
  const byId = new Map(o.districts.map((d) => [d.id, d]));
  const types = (Object.entries(div.unplaced.byType) as [EmergencyType, number][]).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  const top = types.length > 5 ? types.slice(0, 4) : types;
  const rest = types.slice(top.length).reduce((n, [, c]) => n + c, 0);
  const bars: [string, number][] = [...top.map(([t, n]) => [rt(lang, `type.${t}`), n] as [string, number]), ...(rest ? [[rt(lang, "unplaced.others"), rest] as [string, number]] : [])];
  const maxBar = Math.max(1, ...bars.map(([, n]) => n));
  const slices: [string, number][] = [
    ...div.unplaced.districts.slice(0, 4).map((x) => [nameOf(lang, byId.get(x.districtId)!), x.count] as [string, number]),
    ...(div.unplaced.others + div.unplaced.districts.slice(4).reduce((n, x) => n + x.count, 0) > 0
      ? [[rt(lang, "unplaced.others"), div.unplaced.others + div.unplaced.districts.slice(4).reduce((n, x) => n + x.count, 0)] as [string, number]]
      : []),
  ];
  const total = div.unplaced.total;

  // The donut, as arcs on one circle.
  const R = 38;
  const C = 2 * Math.PI * R;
  let offset = 0;

  return (
    <section id="unplaced" className={`${PANEL} flex min-w-0 flex-col p-5`} aria-labelledby="unplaced-title">
      <h2 id="unplaced-title" className="text-[19px] font-semibold text-t-ink">
        {rt(lang, "unplaced.title", { name: nameOf(lang, div) })}
      </h2>
      {total === 0 ? (
        <p className="mt-3 text-[15px] text-t-ink-2">{rt(lang, "unplaced.none")}</p>
      ) : (
        <div className="mt-3 grid items-center gap-6 sm:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
          <ul className="flex flex-col gap-2" aria-label={rt(lang, "unplaced.total", { n: total })}>
            {bars.map(([label, n]) => (
              <li key={label} className="grid grid-cols-[minmax(0,140px)_minmax(0,1fr)] items-center gap-3 text-[13px]">
                <span className="truncate text-t-ink">{label}</span>
                <span className="flex items-center gap-2">
                  <span className="h-2.5 rounded-[2px] bg-r-bar" style={{ width: `${(n / maxBar) * 100}%`, maxWidth: "calc(100% - 28px)" }} aria-hidden />
                  <span className="tabular-nums text-t-ink">{num(lang, n)}</span>
                </span>
              </li>
            ))}
          </ul>
          <div className="flex items-center gap-5">
            <svg width={104} height={104} viewBox="0 0 104 104" role="img" aria-label={slices.map(([l, n]) => `${l} ${n}`).join(", ")} className="shrink-0">
              <g transform="rotate(-90 52 52)">
                {slices.map(([label, n], i) => {
                  const len = (n / total) * C;
                  const el = (
                    <circle key={label} cx={52} cy={52} r={R} fill="none" stroke={DONUT[Math.min(i, DONUT.length - 1)]} strokeWidth={14} strokeDasharray={`${Math.max(0, len - 1.5)} ${C}`} strokeDashoffset={-offset} />
                  );
                  offset += len;
                  return el;
                })}
              </g>
              <text x={52} y={58} textAnchor="middle" className="fill-t-ink text-[20px] font-bold">
                {num(lang, total)}
              </text>
            </svg>
            <ul className="flex min-w-0 flex-1 flex-col gap-1.5 text-[12.5px]" aria-label={rt(lang, "unplaced.byDistrict")}>
              {slices.map(([label, n], i) => (
                <li key={label} className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-[2px]" style={{ background: DONUT[Math.min(i, DONUT.length - 1)] }} aria-hidden />
                  <span className="min-w-0 flex-1 truncate text-t-ink">{label}</span>
                  <span className="tabular-nums text-t-ink">{num(lang, n)}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
      <p className="mt-auto pt-4 text-xs text-t-ink-3">ⓘ {rt(lang, "unplaced.privacy")}</p>
    </section>
  );
}

export { timeOfDay };
