/** Straight-line (great-circle) distance in km. */
export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const r = (d: number) => (d * Math.PI) / 180;
  const a =
    Math.sin(r(lat2 - lat1) / 2) ** 2 + Math.cos(r(lat1)) * Math.cos(r(lat2)) * Math.sin(r(lng2 - lng1) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** Travel time in minutes: straight-line km × 1.35 road detour, at 15 km/h. */
export function travelMinutes(km: number): number {
  return ((km * 1.35) / 15) * 60;
}

/** Where a simulated ambulance is now, from the times stored on its trip. */
export function ambulancePosition(
  trip: {
    from: { lat: number; lng: number };
    patient: { lat: number; lng: number };
    depart_at: string;
    pickup_at: string;
    to?: { lat: number; lng: number };
    leave_at?: string;
    arrive_at?: string;
  },
  nowMs: number,
): { lat: number; lng: number; leg: 'to_patient' | 'with_patient' | 'to_hospital' | 'arrived'; minutesLeft: number } {
  const t0 = Date.parse(trip.depart_at);
  const t1 = Date.parse(trip.pickup_at);
  const lerp = (a: { lat: number; lng: number }, b: { lat: number; lng: number }, f: number) => ({
    lat: a.lat + (b.lat - a.lat) * f,
    lng: a.lng + (b.lng - a.lng) * f,
  });
  if (nowMs < t1) {
    const f = Math.max(0, Math.min(1, (nowMs - t0) / Math.max(1, t1 - t0)));
    return { ...lerp(trip.from, trip.patient, f), leg: 'to_patient', minutesLeft: (t1 - nowMs) / 60000 };
  }
  if (!trip.to || !trip.leave_at || !trip.arrive_at) {
    return { ...trip.patient, leg: 'with_patient', minutesLeft: 0 };
  }
  const t2 = Date.parse(trip.leave_at);
  const t3 = Date.parse(trip.arrive_at);
  if (nowMs < t2) return { ...trip.patient, leg: 'with_patient', minutesLeft: (t3 - nowMs) / 60000 };
  if (nowMs < t3) {
    const f = Math.max(0, Math.min(1, (nowMs - t2) / Math.max(1, t3 - t2)));
    return { ...lerp(trip.patient, trip.to, f), leg: 'to_hospital', minutesLeft: (t3 - nowMs) / 60000 };
  }
  return { lat: trip.to.lat, lng: trip.to.lng, leg: 'arrived', minutesLeft: 0 };
}
