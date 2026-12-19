"use client";
// Radar's country map, as in radar-country-map-FINAL.png: all 64 districts
// coloured in the same four steps as the tiles, hatched where nothing was
// reported, a popup per district, and the districts most short beside it.
// Two layers on top, each switched on and off: the hospitals (a dot per
// hospital, by free ICU beds) and the cases open now, added up by district on
// the server (only districts with 5 or more, as everywhere on Radar).
// District boundaries: BBS / OCHA ROAP via geoBoundaries (CC BY 3.0 IGO),
// simplified; map tiles © OpenStreetMap contributors.
import { useEffect, useRef, useState } from "react";
import "leaflet/dist/leaflet.css";
import type { GeoJSON as LGeoJSON, LayerGroup, Map as LMap, Path } from "leaflet";
import type { Lang } from "@/help/texts";
import type * as api from "./api";
import { Legend, PANEL, StepSwatch, change, nameOf, pct, timeOfDay12 } from "./Overview";
import { STEP_FILL, num, rt, stepOf } from "./texts";

const BOUNDS: [[number, number], [number, number]] = [
  [20.7, 88.0],
  [26.6, 92.7],
];

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function fillFor(short: number, noData: boolean) {
  const step = stepOf(short, noData);
  return step === "none" ? "url(#r-hatch)" : STEP_FILL[step];
}

const HOSP_FILL = { free: "#3f7a57", full: "#a4505a", none: "#8a96a3" } as const;
const LIVE_FILL = "#8e3a49";

export function CountryMap({
  lang,
  o,
  onOpenDistrict,
  hospitals = null,
  live = null,
}: {
  lang: Lang;
  o: api.Overview;
  onOpenDistrict: (id: string) => void;
  hospitals?: api.RadarHospital[] | null;
  live?: api.LiveCases | null;
}) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<LMap | null>(null);
  const shapes = useRef<LGeoJSON | null>(null);
  const marks = useRef<LayerGroup | null>(null);
  const overlay = useRef<LayerGroup | null>(null);
  const [showHospitals, setShowHospitals] = useState(true);
  const [showLive, setShowLive] = useState(true);
  const [ready, setReady] = useState(false);
  const [mode, setMode] = useState<"districts" | "divisions">("districts");
  const [showAll, setShowAll] = useState(false);
  const openRef = useRef(onOpenDistrict);
  useEffect(() => {
    openRef.current = onOpenDistrict;
  }, [onOpenDistrict]);

  // The map and the boundaries, once.
  useEffect(() => {
    let cancelled = false;
    void Promise.all([import("leaflet"), fetch("/radar/bd-districts.geojson").then((r) => r.json())]).then(([L, geo]) => {
      if (cancelled || !el.current) return;
      const m = L.map(el.current, { zoomSnap: 0.1, zoomDelta: 0.5, scrollWheelZoom: false, attributionControl: true, maxBounds: [[19, 86], [28, 94.5]] });
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 12,
        minZoom: 5.5,
        attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors · Districts: BBS / OCHA ROAP via geoBoundaries (CC BY 3.0 IGO)',
      }).addTo(m);
      m.fitBounds(BOUNDS, { padding: [4, 4] });
      // Fill the frame again whenever the panel changes size (it settles after the first paint).
      const fit = new ResizeObserver(() => {
        m.invalidateSize();
        m.fitBounds(BOUNDS, { padding: [4, 4] });
      });
      fit.observe(el.current);
      m.on("unload", () => fit.disconnect());
      shapes.current = L.geoJSON(geo, { style: { weight: 1, color: "#8a96a3", fillOpacity: 1, fillColor: "#e6e9ed" } }).addTo(m);
      marks.current = L.layerGroup().addTo(m);
      overlay.current = L.layerGroup().addTo(m);
      // The hatching for "no data", as an SVG pattern the shapes can use as a fill.
      const svg = m.getPanes().overlayPane.querySelector("svg");
      if (svg && !svg.querySelector("#r-hatch")) {
        const ns = "http://www.w3.org/2000/svg";
        const defs = document.createElementNS(ns, "defs");
        defs.innerHTML =
          '<pattern id="r-hatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="7" height="7" fill="#f3f4f6"/><line x1="0" y1="0" x2="0" y2="7" stroke="#cfd5dc" stroke-width="2"/></pattern>';
        svg.prepend(defs);
      }
      m.on("popupopen", (e) => {
        const btn = e.popup.getElement()?.querySelector<HTMLButtonElement>("[data-open]");
        btn?.addEventListener("click", () => openRef.current(btn.dataset.open!));
      });
      map.current = m;
      setReady(true);
    });
    return () => {
      cancelled = true;
      map.current?.remove();
      map.current = null;
      shapes.current = null;
      marks.current = null;
      overlay.current = null;
    };
  }, []);

  // The hospitals and the live cases: again whenever they, the switches or the language change.
  useEffect(() => {
    if (!ready || !overlay.current) return;
    let cancelled = false;
    void import("leaflet").then((L) => {
      const g = overlay.current;
      if (cancelled || !g) return;
      g.clearLayers();
      if (showHospitals && hospitals) {
        for (const h of hospitals) {
          if (typeof h.lat !== "number" || typeof h.lng !== "number") continue;
          const kind = h.icuBeds === 0 ? "none" : h.icuFree > 0 ? "free" : "full";
          const fill = HOSP_FILL[kind];
          const body = [
            `<strong style="font-size:13px;color:#1f2933">${esc(nameOf(lang, h))}</strong>`,
            h.district ? `<div style="color:#52606d">${esc(nameOf(lang, h.district))}</div>` : "",
            `<div style="color:#52606d">${esc(h.icuBeds ? rt(lang, "map.hospIcu", { free: h.icuFree, total: h.icuBeds }) : rt(lang, "map.hospNoIcu"))}</div>`,
            h.reporting ? "" : `<div style="color:#9a7634">${esc(rt(lang, "map.hospSilent"))}</div>`,
          ];
          L.circleMarker([h.lat, h.lng], {
            radius: 4,
            color: h.reporting ? "#ffffff" : fill,
            weight: h.reporting ? 1 : 1.5,
            fillColor: h.reporting ? fill : "#ffffff",
            fillOpacity: 1,
          })
            .bindPopup(`<div style="font-size:12px;line-height:1.5;min-width:170px">${body.join("")}</div>`, { maxWidth: 240 })
            .addTo(g);
        }
      }
      if (showLive && live) {
        const byId = new Map(o.districts.map((d) => [d.id, d]));
        for (const x of live.districts) {
          const d = byId.get(x.districtId);
          if (!d) continue;
          L.circleMarker([d.lat, d.lng], { radius: 10 + Math.min(10, Math.sqrt(x.count) * 2), color: "#ffffff", weight: 2, fillColor: LIVE_FILL, fillOpacity: 0.92 })
            .bindTooltip(num(lang, x.count), { permanent: true, direction: "center", className: "r-live", interactive: false })
            .bindPopup(`<div style="font-size:12px;line-height:1.5"><strong style="color:#1f2933">${esc(nameOf(lang, d))}</strong><div style="color:#52606d">${esc(rt(lang, "map.livePopup", { n: x.count }))}</div></div>`)
            .addTo(g);
        }
      }
    });
    return () => {
      cancelled = true;
    };
  }, [ready, hospitals, live, showHospitals, showLive, lang, o]);

  // Colours, labels and popups: again whenever the figures, the mode or the language change.
  useEffect(() => {
    if (!ready || !shapes.current || !marks.current) return;
    let cancelled = false;
    void import("leaflet").then((L) => {
      if (cancelled || !shapes.current || !marks.current) return;
      const byId = new Map(o.districts.map((d) => [d.id, d]));
      const divs = new Map(o.divisions.map((v) => [v.id, v]));
      const alerted = new Set(o.massCasualty.map((a) => a.districtId));
      const perDistrict = new Map(
        o.divisions.map((v) => {
          const mine = o.districts.filter((d) => d.divisionId === v.id && !d.noData);
          return [v.id, mine.length ? Math.round(v.short / mine.length) : 0];
        }),
      );
      shapes.current.eachLayer((layer) => {
        const f = (layer as unknown as { feature: { properties: { id: string } } }).feature;
        const d = byId.get(f.properties.id);
        if (!d) return;
        const short = mode === "divisions" ? (perDistrict.get(d.divisionId ?? "") ?? 0) : d.short;
        (layer as Path).setStyle({
          fillColor: fillFor(short, mode === "districts" && d.noData),
          color: alerted.has(d.id) ? "#b42318" : "#8a96a3",
          weight: alerted.has(d.id) ? 2.5 : 1,
          dashArray: alerted.has(d.id) ? "5 4" : undefined,
        });
        const v = divs.get(d.divisionId ?? "");
        const lines = [
          `<div style="display:flex;justify-content:space-between;gap:16px;align-items:baseline"><strong style="font-size:14px;color:#1f2933">${esc(nameOf(lang, d))}</strong>` +
            (d.noData ? "" : `<span style="font-size:13px;font-weight:600;color:#9a7634">${esc(d.short === 0 ? rt(lang, "map.popupShort0") : d.short === 1 ? rt(lang, "map.popupShort1") : rt(lang, "map.popupShort", { n: d.short }))}</span>`) +
            "</div>",
          d.noData
            ? `<div style="color:#52606d">${esc(rt(lang, "tiles.noDataNote"))}</div>`
            : `<div style="color:#52606d">${esc([d.icuBeds ? rt(lang, "district.full", { pct: pct(d.occupancy) }) : null, rt(lang, "map.popupHospitals", { n: d.hospitals })].filter(Boolean).join(" · "))}</div>`,
          !d.noData && change(lang, d.short, d.shortLastWeek) ? `<div style="color:#52606d">${esc(change(lang, d.short, d.shortLastWeek)!)}</div>` : "",
          v ? `<div style="color:#7b8794;font-size:12px">${esc(rt(lang, "map.divisionShort", { name: nameOf(lang, v), n: v.short }))}</div>` : "",
          `<button type="button" data-open="${esc(d.id)}" style="margin-top:6px;color:#8e3a49;font-weight:600;font-size:13px">${esc(rt(lang, "map.openDistrict"))} →</button>`,
        ];
        layer.unbindPopup();
        layer.bindPopup(`<div style="font-size:12px;line-height:1.5;min-width:190px">${lines.join("")}</div>`, { closeButton: true, maxWidth: 260 });
      });

      marks.current.clearLayers();
      if (mode === "districts") {
        for (const d of o.districts) {
          if (d.noData) continue;
          if (d.short >= 5)
            L.tooltip({ permanent: true, direction: "center", className: "r-label", interactive: false }).setLatLng([d.lat, d.lng]).setContent(num(lang, d.short)).addTo(marks.current);
          if ((d.occupancy ?? 0) >= 0.9)
            L.circleMarker([d.lat + 0.09, d.lng + 0.11], { radius: 4, color: "#fff", weight: 1.5, fillColor: "#a4505a", fillOpacity: 1, interactive: false }).addTo(marks.current);
        }
      } else {
        for (const v of o.divisions) {
          const mine = o.districts.filter((d) => d.divisionId === v.id);
          if (!mine.length) continue;
          const lat = mine.reduce((n, d) => n + d.lat, 0) / mine.length;
          const lng = mine.reduce((n, d) => n + d.lng, 0) / mine.length;
          L.tooltip({ permanent: true, direction: "center", className: "r-label", interactive: false })
            .setLatLng([lat, lng])
            .setContent(`${esc(nameOf(lang, v))} ${num(lang, v.short)}`)
            .addTo(marks.current);
        }
      }
    });
    return () => {
      cancelled = true;
    };
  }, [ready, o, mode, lang]);

  const ranked = [...o.districts].filter((d) => !d.noData && d.short > 0).sort((a, b) => b.short - a.short || a.nameEn.localeCompare(b.nameEn));
  const listed = showAll ? [...o.districts].sort((a, b) => b.short - a.short || Number(a.noData) - Number(b.noData) || a.nameEn.localeCompare(b.nameEn)) : ranked.slice(0, 9);
  const divs = new Map(o.divisions.map((v) => [v.id, v]));
  const divisionsByShort = [...o.divisions].sort((a, b) => b.short - a.short);

  return (
    <div className="grid gap-4 lg:h-full lg:min-h-0 lg:grid-cols-[minmax(0,1fr)_336px]">
      <section className={`${PANEL} flex min-h-[560px] min-w-0 flex-col p-4 lg:min-h-0`} aria-labelledby="map-title">
        <div className="flex flex-wrap items-center justify-between gap-3 px-1 pb-3">
          <h2 id="map-title" className="text-[19px] font-semibold text-t-ink">
            {rt(lang, "map.title")}
          </h2>
          <div className="flex rounded-[4px] border border-t-line bg-white p-0.5 text-[13px] font-medium" role="group" aria-label={rt(lang, "map.title")}>
            {(["districts", "divisions"] as const).map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={mode === m}
                onClick={() => setMode(m)}
                className={`h-8 rounded-[3px] px-4 ${mode === m ? "bg-t-hover font-semibold text-t-ink" : "text-t-ink-2 hover:bg-t-hover/60"}`}
              >
                {rt(lang, m === "districts" ? "map.districts" : "map.divisions")}
              </button>
            ))}
          </div>
          <div className="flex gap-2 text-[13px] font-medium" role="group">
            {(
              [
                ["map.layerHospitals", showHospitals, setShowHospitals],
                ["map.layerLive", showLive, setShowLive],
              ] as const
            ).map(([key, on, set]) => (
              <button
                key={key}
                type="button"
                aria-pressed={on}
                onClick={() => set(!on)}
                className={`flex h-9 items-center gap-2 rounded-[4px] border px-3 ${on ? "border-t-ink-2 bg-white font-semibold text-t-ink" : "border-t-line bg-white text-t-ink-3"}`}
              >
                <span aria-hidden className={`h-3 w-3 rounded-[2px] border ${on ? "border-t-ink bg-t-ink" : "border-t-line bg-white"}`} />
                {rt(lang, key)}
              </button>
            ))}
          </div>
        </div>
        <div className="r-map relative min-h-0 flex-1 overflow-hidden rounded-[4px] border border-t-line">
          <div ref={el} role="img" aria-label={rt(lang, "map.label")} className="absolute inset-0 z-0" />
          <div className="absolute bottom-6 left-3 z-[500] rounded-[4px] border border-t-line bg-white/95 px-3 py-2.5">
            <p className="mb-2 text-xs font-semibold text-t-ink">{rt(lang, "legend.title")}</p>
            <Legend lang={lang} vertical />
            {showHospitals && hospitals ? (
              <ul className="mt-2 flex flex-col gap-1 border-t border-t-line pt-2 text-xs text-t-ink-2">
                {(
                  [
                    ["free", "map.hospFree"],
                    ["full", "map.hospNone"],
                    ["none", "map.hospNoIcu"],
                  ] as const
                ).map(([k, key]) => (
                  <li key={k} className="flex items-center gap-2">
                    <span aria-hidden className="h-2.5 w-2.5 rounded-full border border-white" style={{ background: HOSP_FILL[k] }} />
                    {rt(lang, key)}
                  </li>
                ))}
                <li className="flex items-center gap-2">
                  <span aria-hidden className="h-2.5 w-2.5 rounded-full border-[1.5px] border-t-ink-3 bg-white" />
                  {rt(lang, "map.hospSilent")}
                </li>
              </ul>
            ) : null}
            {showLive && live ? (
              <div className="mt-2 border-t border-t-line pt-2 text-xs text-t-ink-2">
                <p className="flex items-center gap-2 font-semibold text-t-ink">
                  <span aria-hidden className="h-3 w-3 rounded-full" style={{ background: LIVE_FILL }} />
                  {rt(lang, "map.liveTitle")}
                </p>
                <p>{rt(lang, "map.liveNote", { n: live.total })}</p>
                {live.others ? <p>{rt(lang, "map.liveOthers", { n: live.others })}</p> : null}
              </div>
            ) : null}
          </div>
        </div>
      </section>

      <aside className={`${PANEL} flex min-w-0 flex-col p-5 lg:min-h-0 lg:overflow-y-auto`} aria-labelledby="worst-title">
        <h2 id="worst-title" className="text-[19px] font-semibold text-t-ink">
          {rt(lang, "map.worst")}
        </h2>
        <p className="flex items-baseline gap-2">
          <span className="text-[32px] font-bold leading-tight tabular-nums text-r-rose">{num(lang, o.national.short)}</span>
          <span className="text-[13px] text-t-ink-2">
            {rt(lang, "map.nationwide")} · {change(lang, o.national.short, o.national.shortLastWeek)}
          </span>
        </p>
        <ul className="mt-2 flex flex-col">
          {listed.map((d) => {
            const v = divs.get(d.divisionId ?? "");
            return (
              <li key={d.id} className="border-b border-t-line">
                <button type="button" onClick={() => onOpenDistrict(d.id)} className="flex w-full items-center gap-3 py-1 text-left leading-snug hover:bg-t-hover/50">
                  <StepSwatch step={stepOf(d.short, d.noData)} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5 text-[15px] text-t-ink">
                      {nameOf(lang, d)}
                      {(d.occupancy ?? 0) >= 0.9 && !d.noData ? <span className="h-1.5 w-1.5 rounded-full bg-r-rose" role="img" aria-label={rt(lang, "tiles.full")} /> : null}
                    </span>
                    {v ? <span className="block text-xs text-t-ink-3">{rt(lang, "tiles.division", { name: nameOf(lang, v) })}</span> : null}
                  </span>
                  <span className="text-[17px] font-semibold tabular-nums text-t-ink">{d.noData ? "—" : num(lang, d.short)}</span>
                </button>
              </li>
            );
          })}
        </ul>
        <button type="button" onClick={() => setShowAll((s) => !s)} className="mt-3 self-start text-sm font-semibold text-t-wine hover:underline">
          {showAll ? rt(lang, "map.fewer") : `${rt(lang, "map.all")} →`}
        </button>

        <h3 className="mt-4 text-sm font-semibold text-t-ink">{rt(lang, "map.byDivision")}</h3>
        <dl className="mt-2 grid grid-cols-2 gap-x-6 gap-y-1.5 text-[13px]">
          {divisionsByShort.map((v) => (
            <div key={v.id} className="flex justify-between">
              <dt className="text-t-ink-2">{nameOf(lang, v)}</dt>
              <dd className="tabular-nums text-t-ink">{num(lang, v.short)}</dd>
            </div>
          ))}
        </dl>

        <div className="mt-auto pt-4 text-[13px]">
          <p className="font-semibold text-t-ink-2">{rt(lang, "cov.line", { band: rt(lang, `cov.${o.coverage.band}`) })}</p>
          <p className="text-t-ink-3">
            {rt(lang, "cov.short", { r: o.coverage.reporting, t: o.coverage.hospitals, time: o.coverage.updatedAt ? timeOfDay12(lang, o.coverage.updatedAt) : "—" })}
          </p>
        </div>
      </aside>
    </div>
  );
}
