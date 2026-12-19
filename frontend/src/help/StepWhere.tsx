"use client";
// Screen 3: the phone number and the place, together. Location is asked for
// here (a short sheet first, then the phone's own prompt); the family can also
// move the pin or choose the area by hand.
import type { Area } from "./api";
import { PinIcon } from "./icons";
import { MapPicker } from "./MapPicker";
import { Note, ProblemNote } from "./Shell";
import { t, type Lang } from "./texts";

export type Place =
  /** Not asked yet: the "Allow your location?" sheet shows. */
  | { state: "ask" }
  /** The family chose to set the place themselves. */
  | { state: "manual" }
  | { state: "waiting" }
  | { state: "failed" }
  | { state: "ok"; lat: number; lng: number; source: "gps" | "map" | "area"; areaId?: string };

export function StepWhere({
  lang,
  phone,
  setPhone,
  phoneProblem,
  place,
  setPlace,
  onAllow,
  areas,
  nearArea,
  problem,
}: {
  lang: Lang;
  phone: string;
  setPhone: (s: string) => void;
  phoneProblem: boolean;
  place: Place;
  setPlace: (p: Place) => void;
  /** "Allow location": the phone then asks too. */
  onAllow: () => void;
  areas: Area[];
  /** The area nearest the point, if it is close. */
  nearArea: Area | null;
  problem: string | null;
}) {
  const areaName = (a: Area) => (lang === "bn" ? a.nameBn : a.nameEn);
  const point = place.state === "ok" ? { lat: place.lat, lng: place.lng } : null;
  const sourceText =
    place.state === "ok" ? t(lang, place.source === "gps" ? "where.gps.source" : place.source === "map" ? "where.map.source" : "where.area.source") : "";

  return (
    <div className="flex flex-col gap-3">
      <h1 className="text-[33px] font-bold leading-tight">{t(lang, "where.title")}</h1>

      <section className="glass flex flex-col gap-2 p-3">
        <label htmlFor="phone" className="px-1 font-semibold">
          {t(lang, "where.phone")}
        </label>
        <input
          id="phone"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="01XXXXXXXXX"
          className={`h-12 rounded-2xl border bg-white/90 px-3 text-lg tracking-wide outline-none focus:border-wine ${phoneProblem ? "border-amber" : "border-line"}`}
        />
        {phoneProblem ? <Note tone="amber">{t(lang, "where.phone.invalid")}</Note> : <p className="px-1 text-xs text-ink-2">{t(lang, "where.phone.note")}</p>}
      </section>

      <section className="glass flex flex-col gap-2 p-3">
        <h2 className="px-1 font-semibold">{t(lang, "where.place")}</h2>
        <p className="flex items-center gap-2 rounded-2xl bg-white/80 px-3 py-2">
          <span className="text-wine">
            <PinIcon />
          </span>
          <span className="flex-1 font-semibold">
            {place.state === "ask" || place.state === "manual"
              ? <span className="font-normal text-hint">{t(lang, "where.notSet")}</span>
              : place.state === "waiting"
              ? t(lang, "where.gps.waiting")
              : place.state === "failed"
                ? t(lang, "where.gps.fail")
                : nearArea
                  ? t(lang, "where.gps.near", { area: areaName(nearArea) })
                  : `${place.lat.toFixed(4)}, ${place.lng.toFixed(4)}`}
          </span>
          {sourceText ? <span className="text-sm text-ink-2">{sourceText}</span> : null}
        </p>
        <MapPicker point={point} onPick={(lat, lng) => setPlace({ state: "ok", lat, lng, source: "map" })} credit={t(lang, "common.mapCredit")} />
        <p className="px-1 text-xs text-ink-2">{t(lang, "where.map.hint")}</p>
        <label className="flex flex-col gap-1 px-1">
          <span className="text-sm text-ink-2">{t(lang, "where.area.pick")}</span>
          <select
            value={place.state === "ok" && place.source === "area" ? place.areaId : ""}
            onChange={(e) => {
              const a = areas.find((x) => x.id === e.target.value);
              if (a) setPlace({ state: "ok", lat: a.lat, lng: a.lng, source: "area", areaId: a.id });
            }}
            className="h-12 rounded-2xl border border-line bg-white/90 px-3 text-base outline-none focus:border-wine"
          >
            <option value="">{t(lang, "where.area.none")}</option>
            {areas.map((a) => (
              <option key={a.id} value={a.id}>
                {areaName(a)} · {lang === "bn" ? a.district.nameBn : a.district.nameEn}
              </option>
            ))}
          </select>
        </label>
      </section>

      <p className="px-1 text-sm text-ink-2">{t(lang, "where.consent")}</p>
      {problem ? <ProblemNote>{problem}</ProblemNote> : null}

      {place.state === "ask" ? (
        // Asked here, before the phone's own prompt, never on the start screen.
        <div className="fixed inset-0 z-[999] flex items-end bg-ink/35" role="dialog" aria-modal="true" aria-labelledby="loc-title">
          <div className="mx-auto w-full max-w-[480px] rounded-t-[28px] bg-page px-5 pb-[96px] pt-3 shadow-[0_-8px_30px_rgb(42_18_25/0.18)]">
            <div className="mx-auto mb-4 h-1.5 w-12 rounded-full bg-line" aria-hidden />
            <span className="flex h-14 w-14 items-center justify-center rounded-full border-2 border-wine bg-wine-soft text-wine">
              <PinIcon />
            </span>
            <h2 id="loc-title" className="mt-3 text-[26px] font-bold leading-tight">
              {t(lang, "loc.title")}
            </h2>
            <p className="mt-1 text-[16px] text-ink-2">{t(lang, "loc.why")}</p>
            <p className="mt-2 text-[15px] text-ink">{t(lang, "loc.who")}</p>
            <button type="button" onClick={onAllow} className="mt-4 h-14 w-full rounded-full bg-wine text-lg font-semibold text-white">
              {t(lang, "loc.allow")}
            </button>
            <button type="button" onClick={() => setPlace({ state: "manual" })} className="mt-2 h-14 w-full rounded-full border border-line bg-white text-lg font-semibold text-ink">
              {t(lang, "loc.manual")}
            </button>
            <p className="mt-2 text-center text-xs text-ink-2">{t(lang, "loc.next")}</p>
          </div>
        </div>
      ) : null}
    </div>
  );
}
