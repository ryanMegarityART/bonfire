import type { Track } from "@/core";
import type { ClientCommand, PlayerCommand, RoomView } from "@/server/service";

import type { TvCode } from "./screen-code";
import { SCREEN_LOST_HEADER } from "./api-headers";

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
  return (await request(path, init)).body;
}

/** `call`, with the response's headers. */
async function request(
  path: string,
  init?: RequestInit,
): Promise<{ body: unknown; headers: Headers }> {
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
  if (response.status === 204) return { body: null, headers: response.headers };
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
  return { body, headers: response.headers };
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
  view: async (code: string, since?: number) =>
    (await roomApi.poll(code, since)).view,
  /**
   * `view`, with whether the party's TV seems lost, which can change while the version does not: null when
   * the server did not say (the view has it then, or an older server).
   */
  poll: async (code: string, since?: number) => {
    const { body, headers } = await request(
      `/api/rooms/${code}${since === undefined ? "" : `?since=${since}`}`,
    );
    const lost = headers.get(SCREEN_LOST_HEADER);
    return {
      view: body as RoomView | null,
      screenLost: lost === null ? null : lost === "1",
    };
  },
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
  /** Moves party `code`'s music to the TV showing `tv` (host only). */
  link: (code: string, tv: TvCode) => post(`/api/rooms/${code}/screen`, tv),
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
      // "away": linking a TV, or coming back, carries on playing; a pause the host chose stays.
      body: JSON.stringify({ type: "pause", paused: true, reason: "away" }),
      headers: { "Content-Type": "application/json" },
      keepalive: true,
    }).catch(() => {});
  } catch {
    // Nothing to do: the guests see the song as playing until the page is back.
  }
}
