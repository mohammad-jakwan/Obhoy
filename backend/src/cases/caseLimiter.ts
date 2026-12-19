/**
 * Caps how many cases can be sent: at most `perPhone` per phone number and
 * `perIp` per IP address inside `windowMs` (default 3 and 10 per hour).
 * A red case is never refused (see the route), but it still counts.
 *
 * Kept in memory, like LoginLimiter: fine for the single demo server.
 */
export interface CaseLimits {
  perPhone: number;
  perIp: number;
  windowMs: number;
}

export type CaseLimitHit = { by: "phone" | "ip"; retryAfterMs: number };

export class CaseLimiter {
  private readonly limits: CaseLimits;
  private sent = new Map<string, number[]>();

  constructor(
    limits: Partial<CaseLimits> = {},
    private readonly now: () => number = Date.now,
  ) {
    this.limits = { perPhone: 3, perIp: 10, windowMs: 60 * 60 * 1000, ...limits };
  }

  private recent(key: string): number[] {
    const cutoff = this.now() - this.limits.windowMs;
    const list = (this.sent.get(key) ?? []).filter((t) => t > cutoff);
    if (list.length) this.sent.set(key, list);
    else this.sent.delete(key);
    return list;
  }

  private waitMs(key: string, max: number): number {
    const list = this.recent(key);
    if (list.length < max) return 0;
    return list[list.length - max]! + this.limits.windowMs - this.now();
  }

  /** Which limit this case would break, or null if it may be sent. */
  check(phone: string | undefined, ip: string): CaseLimitHit | null {
    const byPhone = phone ? this.waitMs(`phone:${phone}`, this.limits.perPhone) : 0;
    if (byPhone > 0) return { by: "phone", retryAfterMs: byPhone };
    const byIp = this.waitMs(`ip:${ip}`, this.limits.perIp);
    if (byIp > 0) return { by: "ip", retryAfterMs: byIp };
    return null;
  }

  /** Count a case now (before it is saved, so two at once can't both slip under the limit). Returns when, for forget(). */
  record(phone: string | undefined, ip: string): number {
    const t = this.now();
    for (const key of keys(phone, ip)) {
      const list = this.recent(key);
      list.push(t);
      this.sent.set(key, list);
    }
    if (this.sent.size > 10_000) for (const key of [...this.sent.keys()]) this.recent(key);
    return t;
  }

  /** Take back a count from record(): the case was not saved after all. */
  forget(phone: string | undefined, ip: string, t: number): void {
    for (const key of keys(phone, ip)) {
      const list = this.sent.get(key);
      const i = list?.lastIndexOf(t) ?? -1;
      if (i >= 0) list!.splice(i, 1);
      if (list && list.length === 0) this.sent.delete(key);
    }
  }
}

const keys = (phone: string | undefined, ip: string) => (phone ? [`phone:${phone}`, `ip:${ip}`] : [`ip:${ip}`]);
