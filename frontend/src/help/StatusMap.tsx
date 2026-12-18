"use client";
// A small map on the accepted status screen: the patient and the hospital that
// took them (white disc with a cross), both in view, and the way between them:
// the road route when there is one (solid), otherwise a dashed straight line.
// With live location on, the patient is a wine dot that moves as the phone's
// GPS point comes in. The demo ambulance (simulated) moves along the way.
// Leaflet touches `window`, so it is loaded only in the browser.
import { useEffect, useRef } from "react";
import "leaflet/dist/leaflet.css";
import type { Map as LMap, Marker, Polyline } from "leaflet";
import { AMBULANCE_HTML } from "./ambulance";

type Point = { lat: number; lng: number };
type Layers = { patient: Marker | null; way: Polyline | null; wayDashed: boolean | null; amb: Marker | null };
type State = { patient: Point | null; live: boolean; road: [number, number][] | null; ambulance: [number, number] | null };

export function StatusMap({
  patient,
  hospital,
  credit,
  label,
  live = false,
  road = null,
  ambulance = null,
}: {
  patient: Point | null;
  hospital: Point;
  credit: string;
  label: string;
  /** The patient point is the phone's moving GPS point. */
  live?: boolean;
  /** [lat, lng] points of the road route; null draws a dashed straight line. */
  road?: [number, number][] | null;
  /** Where the demo ambulance is now; null hides it. */
  ambulance?: [number, number] | null;
}) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<LMap | null>(null);
  const layers = useRef<Layers>({ patient: null, way: null, wayDashed: null, amb: null });
  const L = useRef<typeof import("leaflet") | null>(null);
  const latest = useRef<State>({ patient, live, road, ambulance });

  // The map and the hospital: made once per hospital, not on every point.
  useEffect(() => {
    let cancelled = false;
    void import("leaflet").then((lib) => {
      if (cancelled || !el.current) return;
      L.current = lib;
      const m = lib.map(el.current, { zoomControl: false, attributionControl: true, scrollWheelZoom: false });
      lib.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: credit }).addTo(m);
      const h = lib.divIcon({ className: "", html: '<div class="obhoy-pin-hospital">+</div>', iconSize: [30, 30], iconAnchor: [15, 15] });
      lib.marker([hospital.lat, hospital.lng], { icon: h, keyboard: false }).addTo(m);
      map.current = m;
      draw(lib, m, layers.current, latest.current, hospital, true);
    });
    return () => {
      cancelled = true;
      map.current?.remove();
      map.current = null;
      layers.current = { patient: null, way: null, wayDashed: null, amb: null };
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hospital.lat, hospital.lng, credit]);

  // Points move in place as they come in; the road arrives once.
  const key = `${patient?.lat},${patient?.lng},${live},${road ? road.length : 0},${ambulance?.join(",")}`;
  useEffect(() => {
    const roadChanged = latest.current.road !== road;
    latest.current = { patient, live, road, ambulance };
    if (L.current && map.current) draw(L.current, map.current, layers.current, latest.current, hospital, roadChanged);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return <div ref={el} role="img" aria-label={label} className="relative z-0 h-44 w-full overflow-hidden rounded-2xl border border-line" />;
}

function draw(lib: typeof import("leaflet"), m: LMap, layers: Layers, s: State, hospital: Point, refit: boolean) {
  const p = s.patient;
  if (!p) {
    if (refit) m.setView([hospital.lat, hospital.lng], 15);
    return;
  }
  const icon = s.live
    ? lib.divIcon({ className: "", html: '<div class="obhoy-live"></div>', iconSize: [22, 22], iconAnchor: [11, 11] })
    : lib.divIcon({ className: "", html: '<div class="obhoy-pin"></div>', iconSize: [28, 28], iconAnchor: [14, 28] });
  if (layers.patient) {
    layers.patient.setLatLng([p.lat, p.lng]);
    layers.patient.setIcon(icon);
  } else {
    layers.patient = lib.marker([p.lat, p.lng], { icon, keyboard: false, zIndexOffset: 1000 }).addTo(m);
  }

  // The way: the road (solid) or a straight line (dashed) from the patient.
  const road = s.road && s.road.length > 1 ? s.road : null;
  const way: [number, number][] = road ?? [
    [p.lat, p.lng],
    [hospital.lat, hospital.lng],
  ];
  const dashed = !road;
  if (layers.way && layers.wayDashed === dashed) layers.way.setLatLngs(way);
  else {
    layers.way?.remove();
    layers.way = lib
      .polyline(way, dashed ? { color: "#8C1C2E", weight: 2, dashArray: "6 6", opacity: 0.8 } : { color: "#8C1C2E", weight: 4, opacity: 0.75, lineJoin: "round" })
      .addTo(m);
    layers.wayDashed = dashed;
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
    const all = lib.latLngBounds([p.lat, p.lng], [hospital.lat, hospital.lng]);
    for (const pt of way) all.extend(pt);
    m.fitBounds(all, { padding: [36, 36], maxZoom: 16 });
  }
}
