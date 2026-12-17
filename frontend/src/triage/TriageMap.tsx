"use client";
// The open case's map: the patient (wine dot), this hospital (the Obhoy pin)
// and a dashed line between them, both in view. Leaflet touches `window`, so
// it is loaded only in the browser.
import { useEffect, useRef } from "react";
import "leaflet/dist/leaflet.css";
import type { Map as LMap } from "leaflet";

type Point = { lat: number; lng: number };

export function TriageMap({ patient, hospital, label }: { patient: Point; hospital: Point | null; label: string }) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<LMap | null>(null);
  const key = `${patient.lat},${patient.lng},${hospital?.lat},${hospital?.lng}`;

  useEffect(() => {
    let cancelled = false;
    void import("leaflet").then((L) => {
      if (cancelled || !el.current) return;
      map.current?.remove();
      const m = L.map(el.current, { zoomControl: false, attributionControl: true, scrollWheelZoom: false });
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "Map · OpenStreetMap" }).addTo(m);
      const dot = L.divIcon({ className: "", html: '<div class="t-pin-patient"></div>', iconSize: [16, 16], iconAnchor: [8, 8] });
      L.marker([patient.lat, patient.lng], { icon: dot, keyboard: false }).addTo(m);
      if (hospital) {
        const pin = L.icon({ iconUrl: "/obhoy-logo.svg", iconSize: [26, 26], iconAnchor: [13, 24] });
        L.marker([hospital.lat, hospital.lng], { icon: pin, keyboard: false }).addTo(m);
        L.polyline(
          [
            [patient.lat, patient.lng],
            [hospital.lat, hospital.lng],
          ],
          { color: "#8E3A49", weight: 2, dashArray: "6 6", opacity: 0.9 },
        ).addTo(m);
        m.fitBounds(L.latLngBounds([patient.lat, patient.lng], [hospital.lat, hospital.lng]), { padding: [28, 28], maxZoom: 16 });
      } else {
        m.setView([patient.lat, patient.lng], 14);
      }
      map.current = m;
    });
    return () => {
      cancelled = true;
      map.current?.remove();
      map.current = null;
    };
    // Redrawn only when a position changes, not on every clock tick.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return <div ref={el} role="img" aria-label={label} className="relative z-0 h-[182px] w-full overflow-hidden rounded-[4px] border border-t-line" />;
}
