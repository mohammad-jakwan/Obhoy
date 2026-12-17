/** Straight-line (great-circle) distance in km. */
export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const r = (d: number) => (d * Math.PI) / 180;
  const a = Math.sin(r(lat2 - lat1) / 2) ** 2 + Math.cos(r(lat1)) * Math.cos(r(lat2)) * Math.sin(r(lng2 - lng1) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** Travel time in minutes: straight-line km x 1.35 road detour, at 15 km/h. */
export function travelMinutes(km: number): number {
  return ((km * 1.35) / 15) * 60;
}
