/** A per-key sliding-window rate limiter. */
export interface Throttle {
  /** Records one hit for `key`; returns false when it is over the limit. */
  allow(key: string): boolean;
  /** Whether `key` is at its limit now; records nothing. */
  full(key: string): boolean;
}

/**
 * In-memory sliding-window limiter (`limit` hits per `windowMs` per key).
 * State is per server instance: on serverless this is best-effort abuse
 * damping, not a hard guarantee.
 */
export function createThrottle(options: {
  limit: number;
  windowMs: number;
  now?: () => number;
}): Throttle {
  const now = options.now ?? Date.now;
  const hits = new Map<string, number[]>();
  return {
    full(key) {
      const since = now() - options.windowMs;
      const recent = (hits.get(key) ?? []).filter((at) => at > since);
      return recent.length >= options.limit;
    },
    allow(key) {
      const t = now();
      const recent = (hits.get(key) ?? []).filter(
        (at) => at > t - options.windowMs,
      );
      if (recent.length >= options.limit) {
        hits.set(key, recent);
        return false;
      }
      recent.push(t);
      hits.set(key, recent);
      // Keep the map from growing without bound: drop keys that have gone quiet.
      if (hits.size > 10_000) {
        for (const [k, list] of hits)
          if (list.every((at) => at <= t - options.windowMs)) hits.delete(k);
      }
      return true;
    },
  };
}

/**
 * Best-guess client address. Prefers the headers Vercel sets itself
 * (`x-vercel-forwarded-for`, `x-real-ip`), which a caller cannot forge. Falls
 * back to the LAST `x-forwarded-for` entry, the one added by the nearest
 * proxy: earlier entries are whatever the client claimed. Null when there is
 * no address at all (local dev without a proxy); the HTTP layer then uses one
 * shared bucket, or no per-address limit in local development only.
 */
export function clientKey(request: Request): string | null {
  const trusted =
    request.headers.get("x-vercel-forwarded-for") ??
    request.headers.get("x-real-ip");
  if (trusted?.trim()) return trusted.split(",")[0].trim();
  const forwarded = request.headers.get("x-forwarded-for");
  return forwarded?.split(",").at(-1)?.trim() || null;
}
