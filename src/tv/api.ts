/*
 * The TV page's calls to the party API. Written for old TV browsers: no AbortSignal.timeout, no optional
 * chaining at run time (the bundle is compiled down, see scripts/tv-script.mjs).
 */
import type { PlayerCommand, RoomView } from "@/server/service";

/** A failed call: `status` 0 when the server could not be reached. */
export class TvApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(`${status} ${code}`);
    this.name = "TvApiError";
  }
}

const TIMEOUT_MS = 12_000;

/** What GET /api/screens answers. */
export type ScreenState =
  /**
   * `key` goes in the QR code only: it shows that a phone scanned this screen. Absent from servers older
   * than this field, which a deployment rolled back can be.
   */
  | { state: "waiting"; code: string; key?: string; expiresAt: number }
  | { state: "linked"; room: string };

function withTimeout<T>(work: Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new TvApiError(0, "timeout")),
      TIMEOUT_MS,
    );
    work.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

async function call(path: string, body?: unknown): Promise<unknown> {
  let response: Response;
  try {
    response = await withTimeout(
      fetch(path, {
        method: body === undefined ? "GET" : "POST",
        body: body === undefined ? undefined : JSON.stringify(body),
        headers:
          body === undefined ? {} : { "Content-Type": "application/json" },
        cache: "no-store",
        credentials: "same-origin",
      }),
    );
  } catch {
    throw new TvApiError(0, "offline");
  }
  if (response.status === 204) return null;
  const parsed = (await response.json().catch(() => null)) as {
    error?: { code?: string };
  } | null;
  if (!response.ok || parsed === null)
    throw new TvApiError(
      response.status,
      (parsed && parsed.error && parsed.error.code) || "server-error",
    );
  return parsed;
}

export const tvApi = {
  /** A new code for this screen to show. */
  pair: () => call("/api/screens", {}) as Promise<ScreenState>,
  /** Whether this screen has been linked; throws 404 once its code has run out. */
  pairing: () => call("/api/screens") as Promise<ScreenState>,
  /** The party as this screen sees it; null when it is still at version `since`. */
  view: (code: string, since?: number) =>
    call(
      `/api/rooms/${code}${since === undefined ? "" : `?since=${since}`}`,
    ) as Promise<RoomView | null>,
  /** What this screen's player did. */
  player: (code: string, command: PlayerCommand) =>
    call(`/api/rooms/${code}/player`, command).then(() => undefined),
};
