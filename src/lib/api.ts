import type { Track } from "@/core";
import type { ClientCommand, PlayerCommand, RoomView } from "@/server/service";

/** An error the server explained; `message` is written for the person using the page. */
export class RoomApiError extends Error {
  constructor(
    /** HTTP status, or 0 when the server could not be reached. */
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "RoomApiError";
  }
}

/** Phones drop off Wi-Fi without telling the browser; give up on a request rather than hang. */
const TIMEOUT_MS = 12_000;

async function call(path: string, init?: RequestInit): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(path, {
      ...init,
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: init?.body ? { "Content-Type": "application/json" } : undefined,
    });
  } catch {
    throw new RoomApiError(
      0,
      "offline",
      "Can't reach the party. Check your connection and try again.",
    );
  }
  if (response.status === 204) return null;
  const body = (await response.json().catch(() => null)) as {
    error?: { code: string; message: string };
  } | null;
  if (!response.ok || body === null)
    throw new RoomApiError(
      response.ok ? 502 : response.status,
      body?.error?.code ?? "server-error",
      body?.error?.message ??
        `The server answered ${response.status}. Try again.`,
    );
  return body;
}

const post = (path: string, body: unknown = {}) =>
  call(path, {
    method: "POST",
    body: JSON.stringify(body),
  }) as Promise<RoomView>;

/** The browser's calls to the party API. Those that change something return the fresh view. */
export const roomApi = {
  create: () => post("/api/rooms"),
  join: (code: string, name: string) =>
    post(`/api/rooms/${code}/join`, { name }),
  /** Null when the party is still at version `since`. */
  view: (code: string, since?: number) =>
    call(
      `/api/rooms/${code}${since === undefined ? "" : `?since=${since}`}`,
    ) as Promise<RoomView | null>,
  add: (code: string, link: string) => post(`/api/rooms/${code}/add`, { link }),
  search: async (code: string, query: string) =>
    (
      (await call(
        `/api/rooms/${code}/search?q=${encodeURIComponent(query)}`,
      )) as { tracks: Track[] }
    ).tracks,
  /** Null when the command ended the party. */
  command: (code: string, command: ClientCommand) =>
    post(`/api/rooms/${code}/command`, command) as Promise<RoomView | null>,
  /** Moves party `code`'s music to the TV showing `screenCode` (host only). */
  link: (code: string, screenCode: string) =>
    post(`/api/rooms/${code}/screen`, { code: screenCode }),
  /** What this browser's player did, when it is the one that plays. */
  player: (code: string, command: PlayerCommand) =>
    call(`/api/rooms/${code}/player`, {
      method: "POST",
      body: JSON.stringify(command),
    }).then(() => undefined),
};

/**
 * Pauses party `code` as the page goes out of sight: sent with `keepalive`, so it still goes when the
 * browser is about to freeze the page.
 */
export function pauseAsThePageHides(code: string): void {
  try {
    void fetch(`/api/rooms/${code}/command`, {
      method: "POST",
      body: JSON.stringify({ type: "pause", paused: true }),
      headers: { "Content-Type": "application/json" },
      keepalive: true,
    }).catch(() => {});
  } catch {
    // Nothing to do: the guests see the song as playing until the page is back.
  }
}
