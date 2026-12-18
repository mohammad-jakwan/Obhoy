"use client";
// The open case's map: the patient (wine dot), this hospital (the Obhoy pin)
// and the way between them, both in view. The way is the road route from
// OSRM when the backend has one (solid), otherwise a dashed straight line.
// With the family's live location on, the dot moves as the phone's GPS point
// comes in. Leaflet touches `window`, so it is loaded only in the browser.
import { useEffect, useRef } from "react";
import "leaflet/dist/leaflet.css";
import type { Map as LMap, Marker, Polyline } from "leaflet";
import { AMBULANCE_HTML } from "@/help/ambulance";

type Point = { lat: number; lng: number };
type Layers = { marker: Marker | null; line: Polyline | null; road: Polyline | null; amb: Marker | null };
type State = { patient: Point; live: boolean; road: [number, number][] | null; ambulance: [number, number] | null };

export function TriageMap({
  patient,
  hospital,
  label,
  live = false,
  road = null,
  ambulance = null,
}: {
  patient: Point;
  hospital: Point | null;
  label: string;
  live?: boolean;
  /** [lat, lng] points of the road route, or null for a straight line. */
  road?: [number, number][] | null;
  /** Where the demo ambulance is now; null hides it. */
  ambulance?: [number, number] | null;
}) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<LMap | null>(null);
  const L = useRef<typeof import("leaflet") | null>(null);
  const layers = useRef<Layers>({ marker: null, line: null, road: null, amb: null });
  const latest = useRef<State>({ patient, live, road, ambulance });

  // The map and this hospital: made once per case place, not on every point.
  useEffect(() => {
    let cancelled = false;
    void import("leaflet").then((lib) => {
      if (cancelled || !el.current) return;
      L.current = lib;
      const m = lib.map(el.current, { zoomControl: false, attributionControl: true, scrollWheelZoom: false });
      lib.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "Map · OpenStreetMap" }).addTo(m);
      if (hospital) {
        const pin = lib.icon({ iconUrl: "/obhoy-logo.svg", iconSize: [26, 26], iconAnchor: [13, 24] });
        lib.marker([hospital.lat, hospital.lng], { icon: pin, keyboard: false }).addTo(m);
      }
      map.current = m;
      draw(lib, m, layers.current, latest.current, hospital, true);
    });
    return () => {
      cancelled = true;
      map.current?.remove();
      map.current = null;
      layers.current = { marker: null, line: null, road: null, amb: null };
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hospital?.lat, hospital?.lng]);

  // The patient moves in place as new points come in; the road arrives once.
  const roadKey = road ? `${road.length}:${road[0]?.join(",")}:${road[road.length - 1]?.join(",")}` : "none";
  const key = `${patient.lat},${patient.lng},${live},${roadKey},${ambulance?.join(",")}`;
  useEffect(() => {
    const roadChanged = latest.current.road !== road;
    latest.current = { patient, live, road, ambulance };
    if (L.current && map.current) draw(L.current, map.current, layers.current, latest.current, hospital, roadChanged);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return <div ref={el} role="img" aria-label={label} className="relative z-0 h-[182px] w-full overflow-hidden rounded-[4px] border border-t-line" />;
}

function draw(lib: typeof import("leaflet"), m: LMap, layers: Layers, s: State, hospital: Point | null, refit: boolean) {
  const p = s.patient;
  const icon = s.live
    ? lib.divIcon({ className: "", html: '<div class="t-pin-live"></div>', iconSize: [22, 22], iconAnchor: [11, 11] })
    : lib.divIcon({ className: "", html: '<div class="t-pin-patient"></div>', iconSize: [16, 16], iconAnchor: [8, 8] });
  if (layers.marker) {
    layers.marker.setLatLng([p.lat, p.lng]);
    layers.marker.setIcon(icon);
  } else {
    layers.marker = lib.marker([p.lat, p.lng], { icon, keyboard: false, zIndexOffset: 1000 }).addTo(m);
  }
  if (!hospital) {
    if (refit) m.setView([p.lat, p.lng], 14);
    return;
  }
  const ends: [number, number][] = [
    [p.lat, p.lng],
    [hospital.lat, hospital.lng],
  ];
  // The road route (solid) replaces the straight line (dashed).
  if (s.road && s.road.length > 1) {
    if (layers.road) layers.road.setLatLngs(s.road);
    else layers.road = lib.polyline(s.road, { color: "#8E3A49", weight: 4, opacity: 0.85, lineJoin: "round" }).addTo(m);
    layers.line?.remove();
    layers.line = null;
  } else {
    layers.road?.remove();
    layers.road = null;
    if (layers.line) layers.line.setLatLngs(ends);
    else layers.line = lib.polyline(ends, { color: "#8E3A49", weight: 2, dashArray: "6 6", opacity: 0.9 }).addTo(m);
  }
  // The demo ambulance, on top of everything.
  if (s.ambulance) {
    if (layers.amb) layers.amb.setLatLng(s.ambulance);
    else {
      const a = lib.divIcon({ className: "", html: AMBULANCE_HTML, iconSize: [52, 22], iconAnchor: [26, 11] });
      layers.amb = lib.marker(s.ambulance, { icon: a, keyboard: false, zIndexOffset: 2000, interactive: false }).addTo(m);
    }
  } else {
    layers.amb?.remove();
    layers.amb = null;
  }
  // On the first draw, when the road arrives, and whenever the moving dot leaves the view, show it all again.
  if (refit || !m.getBounds().contains([p.lat, p.lng])) {
    const all = lib.latLngBounds(ends);
    if (s.road) for (const pt of s.road) all.extend(pt);
    m.fitBounds(all, { padding: [28, 28], maxZoom: 16 });
  }
}
