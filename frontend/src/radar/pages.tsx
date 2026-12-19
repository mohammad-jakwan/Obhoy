"use client";
// Radar's other pages: every hospital's ICU beds, the full "Plan a fix", the
// forecast (empty until there is real history) and settings.
import { useMemo, useState } from "react";
import type { Lang } from "@/help/texts";
import { LangSwitch } from "@/triage/pages";
import type * as api from "./api";
import { PANEL, Stepper, nameOf } from "./Overview";
import { planDistrict, planNational } from "./plan";
import { ago, num, rt } from "./texts";

export function Empty({ title, body }: { title: string; body?: string }) {
  return (
    <div className={`${PANEL} flex flex-col items-start gap-2 p-6`}>
      <p className="text-lg font-semibold text-t-ink">{title}</p>
      {body ? <p className="max-w-[62ch] text-[15px] leading-relaxed text-t-ink-2">{body}</p> : null}
    </div>
  );
}

// ---------------------------------------------------------------- Hospitals

export function HospitalsPage({
  lang,
  o,
  hospitals,
  district,
  setDistrict,
  now,
}: {
  lang: Lang;
  o: api.Overview;
  hospitals: api.RadarHospital[] | null;
  district: string;
  setDistrict: (id: string) => void;
  now: number;
}) {
  const [q, setQ] = useState("");
  const byId = useMemo(() => new Map(o.districts.map((d) => [d.id, d])), [o.districts]);
  if (!hospitals) return <Empty title={rt(lang, "common.loading")} />;
  const needle = q.trim().toLowerCase();
  const rows = hospitals
    .filter((h) => !district || h.districtId === district)
    .filter((h) => !needle || h.nameEn.toLowerCase().includes(needle) || h.nameBn.includes(q.trim()))
    .sort((a, b) => Number(a.demo) - Number(b.demo) || Number(b.reporting) - Number(a.reporting) || a.icuFree - b.icuFree || a.nameEn.localeCompare(b.nameEn));
  const districtsSorted = [...o.districts].sort((a, b) => nameOf(lang, a).localeCompare(nameOf(lang, b)));

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={rt(lang, "hosp.search")}
          aria-label={rt(lang, "hosp.search")}
          className="h-10 w-full max-w-[320px] rounded-[4px] border border-t-line bg-white px-3 text-[15px] text-t-ink outline-none focus:border-t-ink-2"
        />
        <select value={district} onChange={(e) => setDistrict(e.target.value)} aria-label={rt(lang, "hosp.district")} className="h-10 rounded-[4px] border border-t-line bg-white px-3 text-[15px] text-t-ink">
          <option value="">{rt(lang, "hosp.allDistricts")}</option>
          {districtsSorted.map((d) => (
            <option key={d.id} value={d.id}>
              {nameOf(lang, d)}
            </option>
          ))}
        </select>
        <p className="text-sm text-t-ink-2" role="status">
          {rt(lang, "hosp.count", { n: rows.length })}
        </p>
      </div>
      <div className={`${PANEL} overflow-x-auto`}>
        {rows.length ? (
          <table className="w-full min-w-[720px] text-left text-[14px]">
            <thead>
              <tr className="border-b border-t-line text-[13px] text-t-ink-2">
                <th className="px-5 py-3 font-semibold">{rt(lang, "hosp.name")}</th>
                <th className="px-5 py-3 font-semibold">{rt(lang, "hosp.district")}</th>
                <th className="px-5 py-3 font-semibold">{rt(lang, "hosp.icu")}</th>
                <th className="px-5 py-3 font-semibold">{rt(lang, "hosp.updated")}</th>
                <th className="px-5 py-3 font-semibold">{rt(lang, "hosp.status")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, 400).map((h) => {
                const d = byId.get(h.districtId);
                return (
                  <tr key={h.id} className="border-b border-t-line last:border-0">
                    <td className="px-5 py-2.5 text-t-ink">
                      {nameOf(lang, h)}
                      {h.demo ? <span className="ml-2 rounded-[3px] bg-t-hover px-1.5 py-0.5 text-[11px] font-semibold text-t-ink-3">{rt(lang, "hosp.demo")}</span> : null}
                    </td>
                    <td className="px-5 py-2.5 text-t-ink-2">{d ? nameOf(lang, d) : h.districtId}</td>
                    <td className={`px-5 py-2.5 tabular-nums ${h.icuBeds && h.icuFree === 0 ? "text-r-rose" : "text-t-ink"}`}>
                      {h.icuBeds ? rt(lang, "district.freeOf", { free: h.icuFree, total: h.icuBeds }) : rt(lang, "district.noIcu")}
                    </td>
                    <td className="px-5 py-2.5 text-t-ink-2">{h.updatedAt ? ago(lang, h.updatedAt, now) : rt(lang, "hosp.never")}</td>
                    <td className="px-5 py-2.5">
                      <span className={`inline-flex items-center gap-1.5 text-[13px] ${h.reporting ? "text-r-sage" : "text-r-sand"}`}>
                        <span className={`h-2 w-2 rounded-full ${h.reporting ? "bg-r-sage" : "bg-r-sand"}`} aria-hidden />
                        {rt(lang, h.reporting ? "hosp.reporting" : "hosp.notReporting")}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <p className="p-6 text-[15px] text-t-ink-2">{rt(lang, "hosp.none")}</p>
        )}
      </div>
      <p className="text-xs text-t-ink-3">{rt(lang, "cov.explain")}</p>
    </div>
  );
}

// ---------------------------------------------------------------- Plan a fix

export function PlanPage({ lang, o, plan, setPlan }: { lang: Lang; o: api.Overview; plan: Record<string, number>; setPlan: (p: Record<string, number>) => void }) {
  const rows = o.districts
    .filter((d) => !d.noData && (d.short > 0 || (plan[d.id] ?? 0) > 0))
    .sort((a, b) => b.short - a.short || a.nameEn.localeCompare(b.nameEn));
  const added = Object.values(plan).reduce((n, v) => n + v, 0);
  const nationalAfter = planNational(o.national.short, o.districts, plan);
  const placed = o.districts.reduce((n, d) => {
    const r = planDistrict(d, plan[d.id] ?? 0);
    return n + (d.unplaced7 != null && r.unplacedAfter != null ? d.unplaced7 - r.unplacedAfter : 0);
  }, 0);
  const divs = new Map(o.divisions.map((v) => [v.id, v]));

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3.5 sm:grid-cols-3">
        {[
          [rt(lang, "plan.added"), num(lang, added)],
          [rt(lang, "plan.national"), `${num(lang, o.national.short)} → ${num(lang, nationalAfter)}`],
          [rt(lang, "plan.placed"), num(lang, placed)],
        ].map(([label, value]) => (
          <section key={label} className={`${PANEL} px-5 py-4`}>
            <h2 className="text-[15px] font-medium text-t-ink-2">{label}</h2>
            <p className="mt-2 text-[30px] font-bold leading-none tabular-nums text-t-ink" aria-live="polite">
              {value}
            </p>
          </section>
        ))}
      </div>
      <section className={`${PANEL} overflow-x-auto`} aria-labelledby="plan-title">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 pb-2 pt-4">
          <h2 id="plan-title" className="text-[19px] font-semibold text-t-ink">
            {rt(lang, "plan.onlyShort")}
          </h2>
          <button type="button" onClick={() => setPlan({})} disabled={!added} className="h-9 rounded-[4px] border border-t-line bg-white px-3 text-sm font-semibold text-t-ink hover:bg-t-hover disabled:opacity-40">
            {rt(lang, "plan.reset")}
          </button>
        </div>
        {rows.length ? (
          <table className="w-full min-w-[720px] text-left text-[14px]">
            <thead>
              <tr className="border-b border-t-line text-[13px] text-t-ink-2">
                <th className="px-5 py-2.5 font-semibold">{rt(lang, "plan.col.district")}</th>
                <th className="px-5 py-2.5 font-semibold">{rt(lang, "plan.col.short")}</th>
                <th className="px-5 py-2.5 font-semibold">{rt(lang, "plan.col.add")}</th>
                <th className="px-5 py-2.5 font-semibold">{rt(lang, "plan.col.after")}</th>
                <th className="px-5 py-2.5 font-semibold">{rt(lang, "plan.col.unplaced")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((d) => {
                const n = plan[d.id] ?? 0;
                const r = planDistrict(d, n);
                const v = divs.get(d.divisionId ?? "");
                return (
                  <tr key={d.id} className="border-b border-t-line last:border-0">
                    <td className="px-5 py-2">
                      <span className="block font-semibold text-t-ink">{nameOf(lang, d)}</span>
                      {v ? <span className="text-xs text-t-ink-3">{rt(lang, "tiles.division", { name: nameOf(lang, v) })}</span> : null}
                    </td>
                    <td className="px-5 py-2 text-[16px] font-semibold tabular-nums text-t-ink">{num(lang, d.short)}</td>
                    <td className="px-5 py-2">
                      <Stepper lang={lang} value={n} onChange={(x) => setPlan({ ...plan, [d.id]: x })} label={rt(lang, "plan.bedsIn", { name: nameOf(lang, d) })} />
                    </td>
                    <td className="px-5 py-2 text-[16px] font-semibold tabular-nums text-t-ink">{num(lang, r.shortAfter)}</td>
                    <td className="px-5 py-2 tabular-nums text-t-ink-2">
                      {d.unplaced7 == null || r.unplacedAfter == null ? rt(lang, "plan.few") : `${num(lang, d.unplaced7)} → ${num(lang, r.unplacedAfter)}`}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <p className="p-5 text-[15px] text-t-ink-2">{rt(lang, "support.none")}</p>
        )}
      </section>
      <p className="max-w-[80ch] text-[13px] text-t-ink-2">{rt(lang, "plan.how")}</p>
      <p className="text-[13px] font-semibold text-t-ink-2">{rt(lang, "plan.note")}</p>
    </div>
  );
}

// ---------------------------------------------------------------- Forecast and Settings

export function ForecastPage({ lang }: { lang: Lang }) {
  return <Empty title={rt(lang, "forecast.title")} body={rt(lang, "forecast.body")} />;
}

export function SettingsPage({ lang, setLang, name, demo, onSignOut }: { lang: Lang; setLang: (l: Lang) => void; name: string; demo: boolean; onSignOut: () => void }) {
  const row = "flex flex-wrap items-center justify-between gap-3 border-b border-t-line px-5 py-4 last:border-0";
  return (
    <section className={`${PANEL} max-w-[760px]`}>
      <div className={row}>
        <p className="text-[15px] font-semibold text-t-ink">{rt(lang, "common.language")}</p>
        <LangSwitch lang={lang} setLang={setLang} />
      </div>
      <div className={row}>
        <div>
          <p className="text-[15px] font-semibold text-t-ink">{rt(lang, "settings.data")}</p>
          <p className="text-[13px] text-t-ink-2">{rt(lang, demo ? "settings.demoOn" : "settings.demoOff")}</p>
        </div>
      </div>
      <div className={row}>
        <div>
          <p className="text-[15px] font-semibold text-t-ink">{rt(lang, "settings.account")}</p>
          <p className="text-[13px] text-t-ink-2">{rt(lang, "settings.signedInAs", { name })}</p>
        </div>
        <button type="button" onClick={onSignOut} className="h-10 rounded-[4px] border border-t-line bg-white px-4 text-sm font-semibold text-t-ink hover:bg-t-hover">
          {rt(lang, "common.signOut")}
        </button>
      </div>
    </section>
  );
}
