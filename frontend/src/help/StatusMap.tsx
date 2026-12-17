"use client";
// A small map on the accepted status screen: the patient (wine pin) and the
// hospital that took them (white disc with a cross), both in view. Leaflet
// touches `window`, so it is loaded only in the browser.
import { useEffect, useRef } from "react";
import "leaflet/dist/leaflet.css";
import type { Map as LMap } from "leaflet";

type Point = { lat: number; lng: number };

export function StatusMap({ patient, hospital, credit, label }: { patient: Point | null; hospital: Point; credit: string; label: string }) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<LMap | null>(null);
  const key = `${patient?.lat},${patient?.lng},${hospital.lat},${hospital.lng}`;

  useEffect(() => {
    let cancelled = false;
    void import("leaflet").then((L) => {
      if (cancelled || !el.current) return;
      map.current?.remove();
      const m = L.map(el.current, { zoomControl: false, attributionControl: true, scrollWheelZoom: false });
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: credit }).addTo(m);
      const h = L.divIcon({ className: "", html: '<div class="obhoy-pin-hospital">+</div>', iconSize: [30, 30], iconAnchor: [15, 15] });
      L.marker([hospital.lat, hospital.lng], { icon: h, keyboard: false }).addTo(m);
      if (patient) {
        const p = L.divIcon({ className: "", html: '<div class="obhoy-pin"></div>', iconSize: [28, 28], iconAnchor: [14, 28] });
        L.marker([patient.lat, patient.lng], { icon: p, keyboard: false }).addTo(m);
        m.fitBounds(L.latLngBounds([patient.lat, patient.lng], [hospital.lat, hospital.lng]), { padding: [36, 36], maxZoom: 16 });
      } else {
        m.setView([hospital.lat, hospital.lng], 15);
      }
      map.current = m;
    });
    return () => {
      cancelled = true;
      map.current?.remove();
      map.current = null;
    };
    // Redrawn only when a position changes (key), not on every status tick.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, credit]);

  return <div ref={el} role="img" aria-label={label} className="relative z-0 h-44 w-full overflow-hidden rounded-2xl border border-line" />;
}
