"use client";
// Screen 3: the phone number and the place, together. GPS started quietly on
// screen 1, so the place is usually ready; the family can move the pin or
// choose the area by hand.
import type { Area } from "./api";
import { PinIcon } from "./icons";
import { MapPicker } from "./MapPicker";
import { Note } from "./Shell";
import { t, type Lang } from "./texts";

export type Place =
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
      <h1 className="text-[28px] font-bold leading-tight">{t(lang, "where.title")}</h1>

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
            {place.state === "waiting"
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
      {problem ? <Note tone="amber">{problem}</Note> : null}
    </div>
  );
}
