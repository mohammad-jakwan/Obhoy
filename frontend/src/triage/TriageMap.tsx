"use client";
// The open case's map: the patient (wine dot), this hospital (the Obhoy pin)
// and a dashed line between them, both in view. With the family's live
// location on, the dot moves as the phone's GPS point comes in. Leaflet
// touches `window`, so it is loaded only in the browser.
import { useEffect, useRef } from "react";
import "leaflet/dist/leaflet.css";
import type { Map as LMap, Marker, Polyline } from "leaflet";

type Point = { lat: number; lng: number };
type Layers = { marker: Marker | null; line: Polyline | null };

export function TriageMap({ patient, hospital, label, live = false }: { patient: Point; hospital: Point | null; label: string; live?: boolean }) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<LMap | null>(null);
  const L = useRef<typeof import("leaflet") | null>(null);
  const layers = useRef<Layers>({ marker: null, line: null });
  const latest = useRef({ patient, live });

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
      placePatient(lib, m, layers.current, latest.current.patient, latest.current.live, hospital, true);
    });
    return () => {
      cancelled = true;
      map.current?.remove();
      map.current = null;
      layers.current = { marker: null, line: null };
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hospital?.lat, hospital?.lng]);

  // The patient: moved in place as new points come in.
  const key = `${patient.lat},${patient.lng},${live}`;
  useEffect(() => {
    latest.current = { patient, live };
    if (L.current && map.current) placePatient(L.current, map.current, layers.current, patient, live, hospital, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return <div ref={el} role="img" aria-label={label} className="relative z-0 h-[182px] w-full overflow-hidden rounded-[4px] border border-t-line" />;
}

function placePatient(lib: typeof import("leaflet"), m: LMap, layers: Layers, p: Point, live: boolean, hospital: Point | null, first: boolean) {
  const icon = live
    ? lib.divIcon({ className: "", html: '<div class="t-pin-live"></div>', iconSize: [22, 22], iconAnchor: [11, 11] })
    : lib.divIcon({ className: "", html: '<div class="t-pin-patient"></div>', iconSize: [16, 16], iconAnchor: [8, 8] });
  if (layers.marker) {
    layers.marker.setLatLng([p.lat, p.lng]);
    layers.marker.setIcon(icon);
  } else {
    layers.marker = lib.marker([p.lat, p.lng], { icon, keyboard: false, zIndexOffset: 1000 }).addTo(m);
  }
  if (hospital) {
    const pts: [number, number][] = [
      [p.lat, p.lng],
      [hospital.lat, hospital.lng],
    ];
    if (layers.line) layers.line.setLatLngs(pts);
    else layers.line = lib.polyline(pts, { color: "#8E3A49", weight: 2, dashArray: "6 6", opacity: 0.9 }).addTo(m);
    // On the first draw, and whenever the moving dot leaves the view, show both again.
    if (first || !m.getBounds().contains([p.lat, p.lng])) m.fitBounds(lib.latLngBounds(pts), { padding: [28, 28], maxZoom: 16 });
  } else if (first) {
    m.setView([p.lat, p.lng], 14);
  }
}
