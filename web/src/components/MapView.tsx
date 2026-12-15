'use client';
// Leaflet with OpenStreetMap tiles. When the tiles can't load (offline mode,
// no internet, or blocked), the map keeps working on a plain gridded
// background and says so: positions, the moving ambulance and the circles
// are all drawn by Leaflet itself, not by the tiles.
import 'leaflet/dist/leaflet.css';
import { useEffect, useRef, useState } from 'react';
import type * as Leaflet from 'leaflet';

export interface MapPoint {
  id: string;
  lat: number;
  lng: number;
  kind: 'patient' | 'amb' | 'hosp' | 'hosp-ok' | 'hosp-dim' | 'dot' | 'amb-dot';
  label?: string;
  title: string;
}
export interface MapCircle {
  id: string;
  lat: number;
  lng: number;
  /** Size on screen in pixels, so a district stays readable at any zoom. */
  radiusPx: number;
  color: string;
  title: string;
}

const SIZE: Record<MapPoint['kind'], number> = { patient: 30, amb: 34, hosp: 28, 'hosp-ok': 34, 'hosp-dim': 22, dot: 12, 'amb-dot': 14 };

export default function MapView(props: {
  points: MapPoint[];
  circles?: MapCircle[];
  tall?: boolean;
  offlineNote: string;
  credit: string;
  label: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const L = useRef<typeof Leaflet | null>(null);
  const map = useRef<Leaflet.Map | null>(null);
  const markers = useRef(new Map<string, Leaflet.Marker>());
  const circleLayer = useRef<Leaflet.LayerGroup | null>(null);
  const fitted = useRef('');
  const [ready, setReady] = useState(false);
  const [noTiles, setNoTiles] = useState(false);
  const { credit } = props;

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const markerMap = markers.current;
    import('leaflet').then((mod) => {
      const lib = ((mod as unknown as { default?: typeof Leaflet }).default ?? mod) as typeof Leaflet;
      if (!alive || !box.current || map.current) return;
      L.current = lib;
      const m = lib.map(box.current, { scrollWheelZoom: false, zoomSnap: 0.5 }).setView([23.78, 90.41], 11);
      const tiles = lib.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: credit });
      let loaded = 0;
      let errors = 0;
      tiles.on('tileload', () => {
        loaded += 1;
        setNoTiles(false);
      });
      tiles.on('tileerror', () => {
        errors += 1;
        if (loaded === 0 && errors >= 2) setNoTiles(true);
      });
      tiles.addTo(m);
      timer = setTimeout(() => {
        if (alive && loaded === 0) setNoTiles(true);
      }, 6000);
      circleLayer.current = lib.layerGroup().addTo(m);
      map.current = m;
      setReady(true);
    });
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
      map.current?.remove();
      map.current = null;
      markerMap.clear();
    };
  }, [credit]);

  useEffect(() => {
    const lib = L.current;
    const m = map.current;
    if (!ready || !lib || !m) return;
    const seen = new Set<string>();
    for (const p of props.points) {
      seen.add(p.id);
      const size = SIZE[p.kind];
      const icon = lib.divIcon({
        className: '',
        html: `<div class="pin pin--${p.kind}" title="${p.title.replace(/"/g, '&quot;')}">${p.label ?? ''}</div>`,
        iconSize: [size, size],
        iconAnchor: [size / 2, size / 2],
      });
      const existing = markers.current.get(p.id);
      if (existing) {
        existing.setLatLng([p.lat, p.lng]);
        existing.setIcon(icon);
      } else {
        markers.current.set(p.id, lib.marker([p.lat, p.lng], { icon, title: p.title, keyboard: false }).addTo(m));
      }
    }
    for (const [id, mk] of markers.current) {
      if (!seen.has(id)) {
        mk.remove();
        markers.current.delete(id);
      }
    }
    circleLayer.current?.clearLayers();
    for (const c of props.circles ?? []) {
      lib
        .circleMarker([c.lat, c.lng], { radius: c.radiusPx, color: c.color, weight: 2, fillColor: c.color, fillOpacity: 0.3 })
        .bindTooltip(c.title)
        .addTo(circleLayer.current!);
    }
    // Fit the view once per set of places (not on every ambulance step).
    const key = [...props.points.filter((p) => p.kind !== 'amb').map((p) => p.id), ...(props.circles ?? []).map((c) => c.id)].sort().join(',');
    if (key && key !== fitted.current) {
      fitted.current = key;
      const pts: [number, number][] = [...props.points.map((p) => [p.lat, p.lng] as [number, number]), ...(props.circles ?? []).map((c) => [c.lat, c.lng] as [number, number])];
      if (pts.length === 1) m.setView(pts[0], 14);
      else m.fitBounds(lib.latLngBounds(pts), { padding: [36, 36], maxZoom: 15 });
    }
  }, [ready, props.points, props.circles]);

  return (
    <div className={`map${props.tall ? ' map--tall' : ''}${noTiles ? ' map--notiles' : ''}`} role="img" aria-label={props.label}>
      <div ref={box} style={{ height: '100%' }} />
      {noTiles ? <p className="map__note">{props.offlineNote}</p> : null}
    </div>
  );
}
