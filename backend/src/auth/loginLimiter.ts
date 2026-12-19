/**
 * Counts wrong passwords per email. After `maxFailures` wrong tries inside
 * `windowMs`, that email is refused until the oldest try leaves the window.
 * A correct login clears the count.
 *
 * Kept in memory: fine for the single demo server. Several servers would
 * need a shared store (e.g. a table) instead.
 */
export class LoginLimiter {
  private failures = new Map<string, number[]>();

  constructor(
    private readonly maxFailures = 5,
    private readonly windowMs = 15 * 60 * 1000,
    private readonly now: () => number = Date.now,
  ) {}

  private recent(key: string): number[] {
    const cutoff = this.now() - this.windowMs;
    const list = (this.failures.get(key) ?? []).filter((t) => t > cutoff);
    if (list.length) this.failures.set(key, list);
    else this.failures.delete(key);
    return list;
  }

  /** Milliseconds until this email may try again, or 0 if it may try now. */
  retryAfterMs(email: string): number {
    const list = this.recent(email);
    if (list.length < this.maxFailures) return 0;
    return list[list.length - this.maxFailures]! + this.windowMs - this.now();
  }

  recordFailure(email: string): void {
    const list = this.recent(email);
    list.push(this.now());
    this.failures.set(email, list);
    if (this.failures.size > 10_000) this.sweep();
  }

  reset(email: string): void {
    this.failures.delete(email);
  }

  private sweep(): void {
    for (const key of [...this.failures.keys()]) this.recent(key);
  }
}
