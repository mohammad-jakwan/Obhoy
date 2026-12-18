"use client";
// A small map on the accepted status screen: the patient and the hospital that
// took them (white disc with a cross), both in view. With live location on,
// the patient is a wine dot that moves as the phone's GPS point comes in.
// Leaflet touches `window`, so it is loaded only in the browser.
import { useEffect, useRef } from "react";
import "leaflet/dist/leaflet.css";
import type { Map as LMap, Marker } from "leaflet";

type Point = { lat: number; lng: number };

export function StatusMap({
  patient,
  hospital,
  credit,
  label,
  live = false,
}: {
  patient: Point | null;
  hospital: Point;
  credit: string;
  label: string;
  /** The patient point is the phone's moving GPS point. */
  live?: boolean;
}) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<LMap | null>(null);
  const marker = useRef<Marker | null>(null);
  const L = useRef<typeof import("leaflet") | null>(null);
  const latest = useRef({ patient, live });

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
      placePatient(lib, m, marker, latest.current.patient, latest.current.live, hospital, true);
    });
    return () => {
      cancelled = true;
      map.current?.remove();
      map.current = null;
      marker.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hospital.lat, hospital.lng, credit]);

  // The patient: moved in place as new points come in.
  const key = `${patient?.lat},${patient?.lng},${live}`;
  useEffect(() => {
    latest.current = { patient, live };
    if (L.current && map.current) placePatient(L.current, map.current, marker, patient, live, hospital, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return <div ref={el} role="img" aria-label={label} className="relative z-0 h-44 w-full overflow-hidden rounded-2xl border border-line" />;
}

function placePatient(
  lib: typeof import("leaflet"),
  m: LMap,
  marker: { current: Marker | null },
  p: Point | null,
  live: boolean,
  hospital: Point,
  first: boolean,
) {
  if (!p) {
    if (first) m.setView([hospital.lat, hospital.lng], 15);
    return;
  }
  const icon = live
    ? lib.divIcon({ className: "", html: '<div class="obhoy-live"></div>', iconSize: [22, 22], iconAnchor: [11, 11] })
    : lib.divIcon({ className: "", html: '<div class="obhoy-pin"></div>', iconSize: [28, 28], iconAnchor: [14, 28] });
  if (marker.current) {
    marker.current.setLatLng([p.lat, p.lng]);
    marker.current.setIcon(icon);
  } else {
    marker.current = lib.marker([p.lat, p.lng], { icon, keyboard: false, zIndexOffset: 1000 }).addTo(m);
  }
  // On the first draw, and whenever the moving dot leaves the view, show both again.
  if (first || !m.getBounds().contains([p.lat, p.lng])) {
    m.fitBounds(lib.latLngBounds([p.lat, p.lng], [hospital.lat, hospital.lng]), { padding: [36, 36], maxZoom: 16 });
  }
}
