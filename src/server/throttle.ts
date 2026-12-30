import { isIP } from "node:net";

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
 * What to count `address` under: an IPv4 address itself, and the /64 network of an IPv6 address, because one
 * home or phone has a whole /64 and changes address within it. Anything else is returned as it is.
 */
export function networkOf(address: string): string {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address);
  if (mapped) return mapped[1];
  if (isIP(address) !== 6) return address;
  const [head, tail] = address.split("%")[0].toLowerCase().split("::");
  const groups = head ? head.split(":") : [];
  if (tail !== undefined) {
    const after = tail ? tail.split(":") : [];
    // A dotted IPv4 ending stands for two groups.
    const width = after.length + (tail.includes(".") ? 1 : 0);
    while (groups.length + width < 8) groups.push("0");
    groups.push(...after);
  }
  const network = groups.slice(0, 4).map((g) => parseInt(g, 16).toString(16));
  return `${network.join(":")}::/64`;
}

/**
 * Best-guess client address (its network, for IPv6: see `networkOf`). Prefers the headers Vercel sets itself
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
  if (trusted?.trim()) return networkOf(trusted.split(",")[0].trim());
  const forwarded = request.headers.get("x-forwarded-for");
  const last = forwarded?.split(",").at(-1)?.trim();
  return last ? networkOf(last) : null;
}
