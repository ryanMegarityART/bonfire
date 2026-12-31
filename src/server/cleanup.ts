import { timingSafeEqual } from "node:crypto";
import type { PartyStore } from "./store";
import type { UsageStore } from "./usage-store";

/** Rooms untouched for this long have expired: long enough to set a party up the evening before. */
export const ROOM_IDLE_LIMIT_MS = 48 * 60 * 60 * 1000;

function sameSecret(given: string, expected: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * The cron route handler (vercel.json schedules it). Vercel calls it with `Authorization: Bearer
 * <CRON_SECRET>`; anything else gets 401, and with no secret configured it refuses everything (500).
 */
export function createCleanupHandler(options: {
  secret: () => string | undefined;
  store: () => PartyStore;
  /** Counters and cached searches; expired ones go too. */
  usage: () => UsageStore;
  now?: () => number;
}): (request: Request) => Promise<Response> {
  return async (request) => {
    const secret = options.secret();
    if (!secret)
      return Response.json(
        {
          error: {
            code: "cron-not-configured",
            message:
              "CRON_SECRET is not set; add it to the Vercel project's environment variables",
          },
        },
        { status: 500 },
      );
    if (
      !sameSecret(
        request.headers.get("authorization") ?? "",
        `Bearer ${secret}`,
      )
    )
      return Response.json(
        {
          error: {
            code: "unauthorized",
            message: "missing or wrong cron secret",
          },
        },
        { status: 401 },
      );
    const now = options.now?.() ?? Date.now();
    const deleted = await options
      .store()
      .deleteIdle(new Date(now - ROOM_IDLE_LIMIT_MS));
    await options.usage().deleteExpired(new Date(now));
    await options.store().deleteExpiredPairings(new Date(now));
    return Response.json({ deleted });
  };
}
