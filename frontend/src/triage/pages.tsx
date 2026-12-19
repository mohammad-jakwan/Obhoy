"use client";
// The desk's pages besides the case lists: the Overview stat cards, Beds,
// Blood bank, Doctors and equipment, Forecast, Prices families see, Settings.
// Everything shown comes from the backend; where there is no data yet the page
// says so plainly instead of showing made-up numbers.
import { useState, type ReactNode } from "react";
import { EQUIP, SPEC, TYPE_NAME, UNIT, pick, type Lang } from "@/help/texts";
import { BLOOD_GROUPS, type Desk, type DeskRequest, type Me, type StockLabel } from "./api";
import { readDoctor, saveDoctor } from "./CaseView";
import { ago, duration, num, taka, timeOfDay, tt } from "./texts";

const PANEL = "t-panel";
const PRIMARY = "inline-flex items-center justify-center rounded-[4px] bg-t-wine font-semibold text-white hover:brightness-110 disabled:opacity-50";
const SECONDARY = "inline-flex items-center justify-center rounded-[4px] border border-t-line bg-white font-semibold text-t-ink hover:bg-t-hover disabled:opacity-50";

const unitName = (lang: Lang, u: string) => pick(lang, UNIT[u] ?? { en: u, bn: u });
const stockLabel = (bags: number): StockLabel => (bags <= 0 ? "None" : bags <= 3 ? "Limited" : "Available");

/** Bags per group in the desk's order; a group with no row counts as 0. */
export function bloodByGroup(desk: Desk | null) {
  return BLOOD_GROUPS.map((g) => {
    const row = desk?.blood.find((b) => b.group === g);
    const bags = row?.bags ?? 0;
    return { group: g, bags, label: row?.label ?? stockLabel(bags), updatedAt: row?.updatedAt ?? null };
  });
}
/** Groups that are Limited or None, lowest first. */
export const lowBlood = (desk: Desk | null) => (desk ? bloodByGroup(desk).filter((b) => b.label !== "Available").sort((a, b) => a.bags - b.bags) : []);

/** A plain empty or loading message inside a panel. */
export function Empty({ title, body }: { title: string; body?: string }) {
  return (
    <div className={`${PANEL} flex flex-col items-start gap-2 p-6`}>
      <p className="text-lg font-semibold text-t-ink">{title}</p>
      {body ? <p className="max-w-[60ch] text-[15px] text-t-ink-2">{body}</p> : null}
    </div>
  );
}

/** Simple line icons for the stat panels, drawn in the label's own grey. */
const STAT_ICON: Record<"cases" | "doctor" | "bed" | "blood", ReactNode> = {
  // A clipboard: the cases waiting.
  cases: (
    <>
      <rect x="5" y="4" width="14" height="17" rx="2" />
      <path d="M9 4V3h6v1M9 10h6M9 14h6M9 18h4" />
    </>
  ),
  // A stethoscope: cases a doctor here took today.
  doctor: (
    <>
      <path d="M6 3v6a5 5 0 0 0 10 0V3" />
      <path d="M11 14v2a4 4 0 0 0 8 0v-2" />
      <circle cx="19" cy="12" r="2" />
    </>
  ),
  bed: (
    <>
      <path d="M3 18V6M3 14h18v4M21 14v-2a3 3 0 0 0-3-3h-7v5" />
      <circle cx="7" cy="11" r="2" />
    </>
  ),
  blood: <path d="M12 3s-6 7-6 11a6 6 0 0 0 12 0c0-4-6-11-6-11z" />,
};

function StatCard({ label, value, sub, icon }: { label: string; value: string; sub: string; icon: keyof typeof STAT_ICON }) {
  return (
    <section className={`${PANEL} flex min-w-0 flex-col px-5 pb-4 pt-5`}>
      <h2 className="flex items-center gap-2 text-[15px] font-medium text-t-ink-2">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="shrink-0">
          {STAT_ICON[icon]}
        </svg>
        {label}
      </h2>
      <p className="mt-2 text-[40px] font-bold leading-none tabular-nums text-t-ink">{value}</p>
      <p className="mt-2.5 truncate text-[13px] text-t-ink-2">{sub}</p>
    </section>
  );
}

/** Waiting now, Accepted today, Free beds, Blood running low. */
export function StatCards({ lang, desk, waiting }: { lang: Lang; desk: Desk | null; waiting: DeskRequest[] }) {
  const by = { red: 0, amber: 0, green: 0 };
  for (const r of waiting) by[r.case.level] += 1;
  const free = desk ? desk.units.reduce((n, u) => n + u.freeBeds, 0) : null;
  const freeSub = desk
    ? desk.units.length
      ? desk.units
          .filter((u) => u.totalBeds > 0)
          .map((u) => `${unitName(lang, u.unit)} ${num(lang, u.freeBeds)}`)
          .join(" · ")
      : tt(lang, "stat.bedsNone")
    : "…";
  const low = lowBlood(desk);
  const lowest = low[0];
  const bloodSub = !desk
    ? "…"
    : !lowest
      ? tt(lang, "stat.bloodOk")
      : `${lowest.bags === 0 ? tt(lang, "stat.bloodEmpty") : lowest.bags === 1 ? tt(lang, "stat.bloodOneLeft") : tt(lang, "stat.bloodLeft", { n: lowest.bags })}${
          low.length > 1 ? ` · ${tt(lang, "stat.bloodMore", { n: low.length - 1 })}` : ""
        }`;

  return (
    <div className="grid grid-cols-2 gap-3.5 xl:grid-cols-4">
      <StatCard icon="cases" label={tt(lang, "stat.waiting")} value={num(lang, waiting.length)} sub={tt(lang, "stat.waitingSub", { c: by.red, s: by.amber, t: by.green })} />
      <StatCard
        icon="doctor"
        label={tt(lang, "stat.accepted")}
        value={desk ? num(lang, desk.acceptedToday) : "…"}
        sub={desk ? (desk.avgAnswerSeconds != null ? tt(lang, "stat.avg", { time: duration(lang, desk.avgAnswerSeconds) }) : tt(lang, "stat.avgNone")) : "…"}
      />
      <StatCard icon="bed" label={tt(lang, "stat.beds")} value={free != null ? num(lang, free) : "…"} sub={freeSub} />
      <StatCard icon="blood" label={tt(lang, "stat.blood")} value={desk ? (lowest ? lowest.group : "—") : "…"} sub={bloodSub} />
    </div>
  );
}

// ---------------------------------------------------------------- Beds

export function BedsPage({
  lang,
  desk,
  now,
  onSave,
  saved,
  setSaved,
}: {
  lang: Lang;
  desk: Desk;
  now: number;
  onSave: (units: { unit: string; freeBeds: number }[]) => Promise<boolean>;
  /** Kept by the desk: a save reloads the beds, which starts this page afresh. */
  saved: boolean;
  setSaved: (saved: boolean) => void;
}) {
  const start = Object.fromEntries(desk.units.map((u) => [u.unit, u.freeBeds]));
  const [free, setFree] = useState<Record<string, number>>(start);
  const [busy, setBusy] = useState(false);
  if (!desk.units.length) return <Empty title={tt(lang, "beds.none")} />;
  const changed = desk.units.filter((u) => free[u.unit] !== u.freeBeds);
  const set = (unit: string, total: number, n: number) => {
    setSaved(false);
    setFree((f) => ({ ...f, [unit]: Math.max(0, Math.min(total, n)) }));
  };
  // Every unit is sent, changed or not: the desk has checked them all, and each
  // counts as updated now (Confirm beds keeps the hospital reporting on Radar).
  const save = async () => {
    setBusy(true);
    const ok = await onSave(desk.units.map((u) => ({ unit: u.unit, freeBeds: free[u.unit] ?? u.freeBeds })));
    setBusy(false);
    setSaved(ok);
  };
  return (
    <div className="flex flex-col gap-3">
      <p className="text-[15px] text-t-ink-2">{tt(lang, "beds.note")}</p>
      <div className={`${PANEL} overflow-x-auto`}>
        <table className="w-full min-w-[620px] text-left">
          <thead>
            <tr className="border-b border-t-line text-sm text-t-ink-2">
              <th className="px-5 py-3 font-semibold">{tt(lang, "beds.unit")}</th>
              <th className="px-5 py-3 font-semibold">{tt(lang, "beds.free")}</th>
              <th className="px-5 py-3 font-semibold">{tt(lang, "beds.total")}</th>
              <th className="w-[28%] px-5 py-3" aria-hidden />
              <th className="px-5 py-3 font-semibold" />
            </tr>
          </thead>
          <tbody>
            {desk.units.map((u) => {
              const n = free[u.unit] ?? u.freeBeds;
              const name = unitName(lang, u.unit);
              return (
                <tr key={u.unit} className="border-b border-t-line last:border-0">
                  <td className="px-5 py-3 text-[15px] font-semibold text-t-ink">{name}</td>
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-1.5">
                      <button type="button" aria-label={`${name}: ${tt(lang, "bloodp.less")}`} disabled={n <= 0} onClick={() => set(u.unit, u.totalBeds, n - 1)} className={`${SECONDARY} h-9 w-9 text-lg`}>
                        −
                      </button>
                      <input
                        inputMode="numeric"
                        value={num(lang, n)}
                        aria-label={tt(lang, "beds.freeIn", { unit: name })}
                        onChange={(e) => set(u.unit, u.totalBeds, Number(e.target.value.replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d))).replace(/\D/g, "")) || 0)}
                        className="h-9 w-14 rounded-[4px] border border-t-line bg-white text-center text-lg font-bold tabular-nums text-t-ink"
                      />
                      <button type="button" aria-label={`${name}: ${tt(lang, "bloodp.more")}`} disabled={n >= u.totalBeds} onClick={() => set(u.unit, u.totalBeds, n + 1)} className={`${SECONDARY} h-9 w-9 text-lg`}>
                        +
                      </button>
                    </div>
                  </td>
                  <td className="px-5 py-3 text-[15px] tabular-nums text-t-ink-2">{num(lang, u.totalBeds)}</td>
                  <td className="px-5 py-3">
                    <div className="h-2 w-full overflow-hidden rounded-[2px] bg-t-line" role="img" aria-label={tt(lang, "beds.freeOf", { free: n, total: u.totalBeds })}>
                      <div className="h-full bg-t-ink-3" style={{ width: `${u.totalBeds ? (n / u.totalBeds) * 100 : 0}%` }} />
                    </div>
                  </td>
                  <td className="px-5 py-3 text-[13px] text-t-ink-3">{tt(lang, "common.updated", { ago: ago(lang, u.updatedAt, now) })}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="flex items-center gap-3">
        <button type="button" disabled={busy} aria-busy={busy} onClick={save} className={`${PRIMARY} h-11 px-5`}>
          {changed.length ? tt(lang, "beds.save") : tt(lang, "beds.confirm")}
        </button>
        <p role="status" className="text-sm text-t-ink-2">
          {saved ? tt(lang, "beds.saved") : changed.length ? tt(lang, "bloodp.unsaved") : ""}
        </p>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Blood bank

export function BloodPage({
  lang,
  desk,
  now,
  onSave,
  saved,
  setSaved,
  asks = [],
}: {
  lang: Lang;
  desk: Desk;
  now: number;
  /** This desk's donor asks to families (newest first), with each family's answer. */
  asks?: DeskRequest["bloodRequests"];
  onSave: (blood: { group: string; bags: number }[], antivenomVials: number) => Promise<boolean>;
  /** Kept by the desk: a save reloads the stock, which starts this page afresh. */
  saved: boolean;
  setSaved: (saved: boolean) => void;
}) {
  const start = Object.fromEntries(bloodByGroup(desk).map((b) => [b.group, b.bags])) as Record<string, number>;
  const [bags, setBags] = useState(start);
  const [vials, setVials] = useState(desk.antivenomVials);
  const [busy, setBusy] = useState(false);
  const dirty = vials !== desk.antivenomVials || BLOOD_GROUPS.some((g) => bags[g] !== start[g]);
  const set = (g: string, n: number) => {
    setSaved(false);
    setBags((b) => ({ ...b, [g]: Math.max(0, Math.min(10_000, n)) }));
  };

  return (
    <div className="flex flex-col gap-4">
      {asks.length ? (
        <section className={`${PANEL} flex flex-col gap-2 p-4`} aria-live="polite">
          <h2 className="text-base font-bold text-t-ink">{tt(lang, "bloodp.asks")}</h2>
          <ul className="flex flex-col gap-1.5">
            {asks.slice(0, 8).map((a) => (
              <li key={a.at} className="flex flex-wrap items-baseline justify-between gap-x-4 text-[15px]">
                <span className="text-t-ink">{tt(lang, "bloodp.askLine", { n: a.bags, group: a.group ?? "", time: timeOfDay(lang, a.at) })}</span>
                {a.reply ? (
                  <span className={`font-semibold ${a.reply.answer === "coming" ? "text-t-green" : "text-t-amber"}`}>
                    {tt(lang, a.reply.answer === "coming" ? "blood.replyComing" : "blood.replyNone", { time: timeOfDay(lang, a.reply.at) })}
                  </span>
                ) : (
                  <span className="text-t-ink-2">{tt(lang, "bloodp.askWaiting")}</span>
                )}
              </li>
            ))}
          </ul>
          {asks.some((a) => a.reply?.answer === "coming") ? <p className="text-sm font-semibold text-t-ink">{tt(lang, "blood.updateStock")}</p> : null}
        </section>
      ) : null}
      <p className="text-[15px] text-t-ink-2">{tt(lang, "bloodp.note")}</p>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {bloodByGroup(desk).map((b) => {
          const n = bags[b.group] ?? 0;
          const label = stockLabel(n);
          return (
            <section key={b.group} className={`${PANEL} flex flex-col gap-2 p-4`}>
              <div className="flex items-center justify-between">
                <h2 className="text-[22px] font-bold text-t-ink">{b.group}</h2>
                <span className="flex items-center gap-1.5 text-[13px] font-semibold text-t-ink-2">
                  {label !== "Available" ? <span className={`h-2.5 w-2.5 rounded-full ${label === "None" ? "bg-t-red" : "bg-t-amber"}`} aria-hidden /> : null}
                  {tt(lang, `stock.${label}`)}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button type="button" aria-label={`${b.group}: ${tt(lang, "bloodp.less")}`} onClick={() => set(b.group, n - 1)} className={`${SECONDARY} h-10 w-10 text-xl`}>
                  −
                </button>
                <label className="sr-only" htmlFor={`bags-${b.group}`}>
                  {b.group}
                </label>
                <input
                  id={`bags-${b.group}`}
                  inputMode="numeric"
                  value={num(lang, n)}
                  onChange={(e) => set(b.group, Number(e.target.value.replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d))).replace(/\D/g, "")) || 0)}
                  className="h-10 w-16 rounded-[4px] border border-t-line bg-white text-center text-lg font-semibold tabular-nums text-t-ink"
                />
                <button type="button" aria-label={`${b.group}: ${tt(lang, "bloodp.more")}`} onClick={() => set(b.group, n + 1)} className={`${SECONDARY} h-10 w-10 text-xl`}>
                  +
                </button>
              </div>
              <p className="text-[12px] text-t-ink-3">{b.updatedAt ? tt(lang, "common.updated", { ago: ago(lang, b.updatedAt, now) }) : "—"}</p>
            </section>
          );
        })}
      </div>

      <section className={`${PANEL} flex flex-wrap items-center gap-4 p-4`}>
        <h2 className="text-lg font-semibold text-t-ink">{tt(lang, "bloodp.antivenom")}</h2>
        <div className="flex items-center gap-2">
          <button type="button" aria-label={`${tt(lang, "bloodp.antivenom")}: ${tt(lang, "bloodp.less")}`} onClick={() => { setSaved(false); setVials((v) => Math.max(0, v - 1)); }} className={`${SECONDARY} h-10 w-10 text-xl`}>
            −
          </button>
          <span className="w-24 text-center text-lg font-semibold tabular-nums text-t-ink">{tt(lang, "bloodp.vials", { n: vials })}</span>
          <button type="button" aria-label={`${tt(lang, "bloodp.antivenom")}: ${tt(lang, "bloodp.more")}`} onClick={() => { setSaved(false); setVials((v) => Math.min(10_000, v + 1)); }} className={`${SECONDARY} h-10 w-10 text-xl`}>
            +
          </button>
        </div>
        <span className="text-[12px] text-t-ink-3">{desk.antivenomUpdatedAt ? tt(lang, "common.updated", { ago: ago(lang, desk.antivenomUpdatedAt, now) }) : ""}</span>
      </section>

      <div className="flex items-center gap-3">
        <button
          type="button"
          disabled={!dirty || busy}
          aria-busy={busy}
          onClick={async () => {
            setBusy(true);
            const ok = await onSave(BLOOD_GROUPS.map((g) => ({ group: g, bags: bags[g] ?? 0 })), vials);
            setBusy(false);
            setSaved(ok);
          }}
          className={`${PRIMARY} h-11 px-6 text-[15px]`}
        >
          {tt(lang, "bloodp.save")}
        </button>
        <span role="status" className="text-sm text-t-ink-2">
          {saved ? tt(lang, "bloodp.saved") : dirty ? tt(lang, "bloodp.unsaved") : ""}
        </span>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Doctors and equipment

function OnOff({ on, onText, offText }: { on: boolean; onText: string; offText: string }) {
  return (
    <span className={`inline-flex items-center gap-2 text-sm font-semibold ${on ? "text-t-ink" : "text-t-ink-3"}`}>
      <span className={`h-2.5 w-2.5 rounded-full border-2 ${on ? "border-t-ink bg-t-ink" : "border-t-ink-3 bg-transparent"}`} aria-hidden />
      {on ? onText : offText}
    </span>
  );
}

export function DoctorsPage({ lang, desk, now }: { lang: Lang; desk: Desk; now: number }) {
  const list = <T,>(title: string, rows: T[], render: (row: T) => { key: string; name: string; on: boolean; at: string }, onText: string, offText: string) => (
    <section className={`${PANEL} flex flex-col`}>
      <h2 className="flex items-baseline justify-between border-b border-t-line px-5 py-3 text-lg font-semibold text-t-ink">
        {title}
        <span className="text-[13px] font-normal text-t-ink-3">{tt(lang, "doc.count", { n: rows.filter((r) => render(r).on).length, total: rows.length })}</span>
      </h2>
      {rows.length ? (
        <ul>
          {rows.map((row) => {
            const x = render(row);
            return (
              <li key={x.key} className="flex items-center gap-3 border-b border-t-line px-5 py-3 last:border-0">
                <span className="flex-1 text-[15px] font-medium text-t-ink">{x.name}</span>
                <OnOff on={x.on} onText={onText} offText={offText} />
                <span className="hidden w-36 text-right text-[12px] text-t-ink-3 sm:block">{tt(lang, "common.updated", { ago: ago(lang, x.at, now) })}</span>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="px-5 py-4 text-sm text-t-ink-2">{tt(lang, "doc.none")}</p>
      )}
    </section>
  );
  const cap = (s: string) => (lang === "en" ? s[0]!.toUpperCase() + s.slice(1) : s);
  const doctors = desk.doctors ?? [];
  return (
    <div className="flex flex-col gap-3">
      <section className={`${PANEL} flex flex-col`} aria-label={tt(lang, "doc.named")}>
        <h2 className="flex items-baseline justify-between border-b border-t-line px-5 py-3 text-lg font-semibold text-t-ink">
          {tt(lang, "doc.named")}
          {doctors.length ? (
            <span className="text-[13px] font-normal text-t-ink-3">{tt(lang, "doc.count", { n: doctors.filter((d) => d.onDuty).length, total: doctors.length })}</span>
          ) : null}
        </h2>
        {doctors.length ? (
          <table className="w-full text-left">
            <thead className="sr-only">
              <tr>
                <th>{tt(lang, "doc.doctors")}</th>
                <th>{tt(lang, "doc.specialty")}</th>
                <th>{tt(lang, "doc.on")}</th>
              </tr>
            </thead>
            <tbody>
              {doctors.map((d) => (
                <tr key={d.id} className="border-b border-t-line last:border-0">
                  <td className="px-5 py-3 text-[15px] font-medium text-t-ink">{d.name}</td>
                  <td className="px-3 py-3 text-[15px] text-t-ink-2">{cap(pick(lang, SPEC[d.specialty] ?? { en: d.specialty, bn: d.specialty }))}</td>
                  <td className="px-5 py-3 text-right">
                    <OnOff on={d.onDuty} onText={tt(lang, "doc.on")} offText={tt(lang, "doc.off")} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="px-5 py-4 text-sm text-t-ink-2">{tt(lang, desk.doctorsReady === false ? "doc.namedNotReady" : "doc.namedNone")}</p>
        )}
      </section>
      <div className="grid gap-4 lg:grid-cols-2">
        {list(
          tt(lang, "doc.specialists"),
          desk.specialists,
          (s) => ({ key: s.specialty, name: cap(pick(lang, SPEC[s.specialty] ?? { en: s.specialty, bn: s.specialty })), on: s.onDuty, at: s.updatedAt }),
          tt(lang, "doc.on"),
          tt(lang, "doc.off"),
        )}
        {list(
          tt(lang, "doc.equipment"),
          desk.equipment,
          (e) => ({ key: e.equipment, name: cap(pick(lang, EQUIP[e.equipment] ?? { en: e.equipment, bn: e.equipment })), on: e.working, at: e.updatedAt }),
          tt(lang, "doc.working"),
          tt(lang, "doc.broken"),
        )}
      </div>
      <p className="text-[13px] text-t-ink-3">{tt(lang, "common.readOnly")}</p>
    </div>
  );
}

// ---------------------------------------------------------------- Forecast

export function ForecastPage({ lang }: { lang: Lang }) {
  return <Empty title={tt(lang, "forecast.empty")} body={tt(lang, "forecast.body")} />;
}

// ---------------------------------------------------------------- Prices families see

export function PricesPage({ lang, desk }: { lang: Lang; desk: Desk }) {
  return (
    <div className="flex flex-col gap-3">
      <p className="text-[15px] font-semibold text-t-ink-2">{desk.pricesPublished ? tt(lang, "prices.published") : tt(lang, "prices.hidden")}</p>
      {desk.prices.length ? (
        <div className={`${PANEL} overflow-x-auto`}>
          <table className="w-full min-w-[520px] text-left">
            <thead>
              <tr className="border-b border-t-line text-sm text-t-ink-2">
                <th className="px-5 py-3 font-semibold">{tt(lang, "prices.type")}</th>
                <th className="px-5 py-3 font-semibold">{tt(lang, "prices.deposit")}</th>
                <th className="px-5 py-3 font-semibold">{tt(lang, "prices.range")}</th>
              </tr>
            </thead>
            <tbody>
              {desk.prices.map((p) => (
                <tr key={p.emergencyType} className="border-b border-t-line last:border-0">
                  <td className="px-5 py-3.5 text-[15px] font-semibold text-t-ink">{pick(lang, TYPE_NAME[p.emergencyType])}</td>
                  <td className="px-5 py-3.5 text-[15px] tabular-nums text-t-ink">{taka(lang, p.depositBdt)}</td>
                  <td className="px-5 py-3.5 text-[15px] tabular-nums text-t-ink">{tt(lang, "prices.rangeValue", { min: taka(lang, p.minBdt), max: taka(lang, p.maxBdt) })}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty title={tt(lang, "prices.none")} />
      )}
      <p className="text-[13px] text-t-ink-3">{tt(lang, "common.readOnly")}</p>
    </div>
  );
}

// ---------------------------------------------------------------- Settings

export function SettingsPage({
  lang,
  setLang,
  sound,
  setSound,
  testSound,
  me,
  email,
  onSignOut,
}: {
  lang: Lang;
  setLang: (l: Lang) => void;
  sound: boolean;
  setSound: (on: boolean) => void;
  testSound: () => void;
  me: Me | null;
  email: string | null;
  onSignOut: () => void;
}) {
  const [doctor, setDoctor] = useState(readDoctor);
  const [saved, setSaved] = useState(false);
  const row = "flex flex-col gap-3 border-b border-t-line px-5 py-4 last:border-0 sm:flex-row sm:items-center";
  return (
    <div className={`${PANEL} flex max-w-[760px] flex-col`}>
      <div className={row}>
        <div className="flex-1">
          <p className="text-[15px] font-semibold text-t-ink">{tt(lang, "common.language")}</p>
        </div>
        <LangSwitch lang={lang} setLang={setLang} />
      </div>
      <div className={row}>
        <div className="flex-1">
          <p className="text-[15px] font-semibold text-t-ink">{tt(lang, "settings.sound")}</p>
          <p className="text-[13px] text-t-ink-2">{tt(lang, "settings.soundNote")}</p>
        </div>
        <div className="flex gap-2">
          <button type="button" aria-pressed={sound} onClick={() => setSound(!sound)} className={`${SECONDARY} h-10 px-4 text-sm`}>
            {tt(lang, sound ? "sound.on" : "sound.off")}
          </button>
          <button type="button" onClick={testSound} className={`${SECONDARY} h-10 px-4 text-sm`}>
            {tt(lang, "settings.test")}
          </button>
        </div>
      </div>
      <form
        className={row}
        onSubmit={(e) => {
          e.preventDefault();
          saveDoctor(doctor.trim());
          setSaved(true);
        }}
      >
        <label className="flex flex-1 flex-col gap-1">
          <span className="text-[15px] font-semibold text-t-ink">{tt(lang, "settings.doctor")}</span>
          <span className="text-[13px] text-t-ink-2">{tt(lang, "settings.doctorNote")}</span>
          <input
            value={doctor}
            onChange={(e) => {
              setDoctor(e.target.value);
              setSaved(false);
            }}
            maxLength={80}
            placeholder="Dr. …"
            className="mt-1 h-11 max-w-[360px] rounded-[4px] border border-t-line bg-white px-3 text-[15px] text-t-ink outline-none focus:border-t-ink-2"
          />
        </label>
        <div className="flex items-center gap-3">
          <span role="status" className="text-sm text-t-ink-2">
            {saved ? tt(lang, "settings.saved") : ""}
          </span>
          <button type="submit" className={`${PRIMARY} h-10 px-5 text-sm`}>
            {tt(lang, "settings.save")}
          </button>
        </div>
      </form>
      <div className={row}>
        <div className="flex-1">
          <p className="text-[15px] font-semibold text-t-ink">{tt(lang, "settings.account")}</p>
          <p className="text-[13px] text-t-ink-2">
            {tt(lang, "settings.hospital")}: {me?.hospital ? (lang === "bn" ? me.hospital.nameBn : me.hospital.nameEn) : "—"}
          </p>
          <p className="text-[13px] text-t-ink-2">
            {tt(lang, "settings.signedInAs")}: {me?.displayName ?? "—"}
            {email ? ` · ${email}` : ""}
          </p>
        </div>
        <button type="button" onClick={onSignOut} className={`${SECONDARY} h-10 px-5 text-sm`}>
          {tt(lang, "common.signOut")}
        </button>
      </div>
    </div>
  );
}

/** EN / বাং, the selected one dark grey (as in the picture). */
export function LangSwitch({ lang, setLang }: { lang: Lang; setLang: (l: Lang) => void }) {
  return (
    <div className="flex rounded-[4px] border border-t-line bg-white p-0.5 text-[13px] font-semibold" role="group" aria-label="Language">
      {(["en", "bn"] as const).map((l) => (
        <button
          key={l}
          type="button"
          aria-pressed={lang === l}
          onClick={() => setLang(l)}
          className={`h-8 min-w-11 rounded-[3px] px-3 ${lang === l ? "bg-t-ink text-white" : "text-t-ink-2 hover:bg-t-hover"}`}
        >
          {l === "en" ? "EN" : "বাং"}
        </button>
      ))}
    </div>
  );
}
