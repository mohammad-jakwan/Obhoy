"use client";
// A Leaflet + OpenStreetMap map with one draggable pin. Tapping the map moves
// the pin. Leaflet touches `window`, so it is loaded only in the browser.
import { useEffect, useRef } from "react";
import "leaflet/dist/leaflet.css";
import type { Map as LMap, Marker } from "leaflet";

const DHAKA: [number, number] = [23.78, 90.4];

export function MapPicker({
  point,
  onPick,
  credit,
}: {
  point: { lat: number; lng: number } | null;
  onPick: (lat: number, lng: number) => void;
  credit: string;
}) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<LMap | null>(null);
  const pin = useRef<Marker | null>(null);
  const pickRef = useRef(onPick);
  useEffect(() => {
    pickRef.current = onPick;
  });

  useEffect(() => {
    let cancelled = false;
    void import("leaflet").then((L) => {
      if (cancelled || !el.current || map.current) return;
      const m = L.map(el.current, { zoomControl: true, attributionControl: true }).setView(point ? [point.lat, point.lng] : DHAKA, point ? 15 : 11);
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: credit }).addTo(m);
      const icon = L.divIcon({ className: "", html: '<div class="obhoy-pin"></div>', iconSize: [28, 28], iconAnchor: [14, 28] });
      const mk = L.marker(point ? [point.lat, point.lng] : DHAKA, { draggable: true, icon, opacity: point ? 1 : 0.5 }).addTo(m);
      mk.on("dragend", () => {
        const p = mk.getLatLng();
        pickRef.current(p.lat, p.lng);
      });
      m.on("click", (e) => {
        mk.setLatLng(e.latlng);
        pickRef.current(e.latlng.lat, e.latlng.lng);
      });
      map.current = m;
      pin.current = mk;
    });
    return () => {
      cancelled = true;
      map.current?.remove();
      map.current = null;
      pin.current = null;
    };
    // The map is made once; the effect below follows the point.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!point || !map.current || !pin.current) return;
    const cur = pin.current.getLatLng();
    if (Math.abs(cur.lat - point.lat) > 1e-6 || Math.abs(cur.lng - point.lng) > 1e-6) {
      pin.current.setLatLng([point.lat, point.lng]);
      map.current.setView([point.lat, point.lng], Math.max(map.current.getZoom(), 14));
    }
    pin.current.setOpacity(1);
  }, [point]);

  return <div ref={el} className="h-56 w-full overflow-hidden rounded-2xl border border-line" />;
}
