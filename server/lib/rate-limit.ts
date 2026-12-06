interface Bucket {
  count: number;
  resetAt: number;
}

/**
 * Small in-memory fixed-window limiter. One process only, which is exactly
 * how Cue is designed to run: a single container with a local SQLite file.
 */
export class RateLimiter {
  private buckets = new Map<string, Bucket>();

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
  ) {}

  consume(key: string): { allowed: boolean; retryAfterMs: number } {
    const now = Date.now();
    const existing = this.buckets.get(key);
    if (!existing || existing.resetAt <= now) {
      this.buckets.set(key, { count: 1, resetAt: now + this.windowMs });
      return { allowed: true, retryAfterMs: 0 };
    }
    existing.count += 1;
    if (existing.count > this.limit) {
      return { allowed: false, retryAfterMs: existing.resetAt - now };
    }
    return { allowed: true, retryAfterMs: 0 };
  }

  sweep(): void {
    const now = Date.now();
    for (const [key, bucket] of this.buckets) {
      if (bucket.resetAt <= now) this.buckets.delete(key);
    }
  }
}

export const limiters = {
  login: new RateLimiter(10, 60_000),
  setup: new RateLimiter(5, 60_000),
  participant: new RateLimiter(40, 60_000),
  publicRead: new RateLimiter(240, 60_000),
  ai: new RateLimiter(6, 60_000),
};

setInterval(() => {
  for (const limiter of Object.values(limiters)) limiter.sweep();
}, 60_000).unref();
