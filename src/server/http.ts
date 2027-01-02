import { createHmac } from "node:crypto";
import { PartyError, type PartyErrorCode } from "@/core";
import { SCREEN_LOST_HEADER } from "@/lib/api-headers";
import { normalizeRoomCode } from "@/lib/room-code";
import { ApiError } from "./errors";
import { createAbuseLimits, type Refund } from "./limits";
import { readTextLimited, TooLargeError } from "./read-limited";
import {
  isScreenKey,
  playerCookieName,
  playerTokenScope,
  readCookie,
  SCREEN_COOKIE,
  SCREEN_TOKEN_SCOPE,
  screenKey,
  SEAT_TOKEN_TTL_SECONDS,
  seatCookie,
  seatCookieName,
  signSeatToken,
  verifySeatToken,
} from "./seat-token";
import { PAIRING_TTL_MS, type RoomService } from "./service";
import { clientKey, createThrottle, type Throttle } from "./throttle";
import type { UsageStore } from "./usage-store";
import {
  parseAdd,
  parseCommand,
  parseJoin,
  parsePlayer,
  parseScreenCode,
} from "./validation";

/** Largest request body accepted, in bytes; real ones are a few hundred. */
export const MAX_BODY_BYTES = 8 * 1024;

const MINUTE = 60 * 1000;

/**
 * Requests allowed per client address. A whole party on one Wi-Fi shares an address, so polling leaves
 * room for 100 phones. Counted in each server instance's memory: on Vercel they damp bursts rather than
 * enforce a total. What must hold across servers is counted in the database (limits.ts), and so are
 * parties, members and songs.
 */
export const ADDRESS_LIMITS = {
  /** Tries at joining, let in or not; who gets in is counted by JOIN_LIMITS. */
  join: { limit: 150, windowMs: 10 * MINUTE },
  view: { limit: 3600, windowMs: MINUTE },
  command: { limit: 600, windowMs: MINUTE },
  add: { limit: 60, windowMs: MINUTE },
  search: { limit: 30, windowMs: MINUTE },
} as const;

/** Requests allowed per member, on top of the address limits, for the calls that reach YouTube. */
export const MEMBER_LIMITS = {
  add: { limit: 12, windowMs: MINUTE },
  search: { limit: 8, windowMs: MINUTE },
} as const;

export { SCREEN_LOST_HEADER };

/** Settings for the HTTP layer. */
export interface HttpConfig {
  /** HMAC secret for seat cookies and for hashing client addresses before they are stored. */
  secret: string;
  /** Add `Secure` to the seat cookie (true behind https). */
  secureCookies: boolean;
  /** Counts what must hold across servers. */
  usage: UsageStore;
  now?: () => number;
  /**
   * Skip the per-address limits for requests with no client address, instead of counting them all in
   * one shared bucket. Only for local development, where no proxy sets the address headers.
   */
  addresslessUnlimited?: boolean;
}

/** The route handlers, independent of Next so they can be tested with plain Requests. */
export interface HttpApi {
  create(request: Request): Promise<Response>;
  join(request: Request, code: string): Promise<Response>;
  /** With `?since=<version>`, answers 204 when nothing has changed. */
  view(request: Request, code: string): Promise<Response>;
  add(request: Request, code: string): Promise<Response>;
  search(request: Request, code: string): Promise<Response>;
  /** Answers 204 when the command ended the party. */
  command(request: Request, code: string): Promise<Response>;
  /** What the player did (a song ended, a pause, its position), from the screen or host that plays. 204. */
  player(request: Request, code: string): Promise<Response>;
  /** A new code for a screen to show, the key for its QR code, and the cookie that later proves it is that screen. */
  pair(request: Request): Promise<Response>;
  /** The state of this screen's pairing; once linked, it hands over the screen's player seat. */
  pairing(request: Request): Promise<Response>;
  /** The host moves the music to the screen showing the code in the body, typed or (with its key) scanned. */
  link(request: Request, code: string): Promise<Response>;
}

const NO_STORE = { "Cache-Control": "no-store" };

const PARTY_ERROR_STATUS: Record<PartyErrorCode, number> = {
  "not-in-room": 403,
  "not-host": 403,
  "bad-name": 400,
  "room-full": 409,
  removed: 403,
  duplicate: 409,
  "too-many-songs": 409,
  "queue-full": 409,
  "no-song": 409,
};

function errorBody(status: number, code: string, message: string): Response {
  return Response.json(
    { error: { code, message } },
    { status, headers: NO_STORE },
  );
}

function errorResponse(error: unknown): Response {
  if (error instanceof ApiError)
    return errorBody(error.status, error.code, error.message);
  if (error instanceof PartyError)
    return errorBody(PARTY_ERROR_STATUS[error.code], error.code, error.message);
  console.error("unexpected error in a party request:", error);
  return errorBody(
    500,
    "server-error",
    "Something went wrong on the server. Try again.",
  );
}

async function readJson(request: Request): Promise<unknown> {
  try {
    const text = await readTextLimited(request, MAX_BODY_BYTES);
    return text ? JSON.parse(text) : {};
  } catch (error) {
    if (error instanceof TooLargeError)
      throw new ApiError(
        413,
        "too-large",
        `That request is too large (the limit is ${error.maxBytes} bytes).`,
      );
    throw new ApiError(400, "bad-json", "The request body must be JSON.");
  }
}

function roomCode(raw: string): string {
  const code = normalizeRoomCode(raw);
  if (!code)
    throw new ApiError(404, "no-room", `"${raw}" is not a party code.`);
  return code;
}

/** Builds the handlers. Each answers JSON; errors become `{ error: { code, message } }` with a status. */
export function createHttpApi(
  service: RoomService,
  config: HttpConfig,
): HttpApi {
  const now = config.now ?? Date.now;
  const byAddress = Object.fromEntries(
    Object.entries(ADDRESS_LIMITS).map(([name, limits]) => [
      name,
      createThrottle({ ...limits, now }),
    ]),
  ) as Record<keyof typeof ADDRESS_LIMITS, Throttle>;
  const byMember = Object.fromEntries(
    Object.entries(MEMBER_LIMITS).map(([name, limits]) => [
      name,
      createThrottle({ ...limits, now }),
    ]),
  ) as Record<keyof typeof MEMBER_LIMITS, Throttle>;

  const slowDown = () =>
    new ApiError(429, "slow-down", "That's a lot at once. Wait a minute.");

  // No address (never on Vercel, which always sets it): one shared bucket, except in local development.
  const addressKey = (request: Request) =>
    clientKey(request) ?? (config.addresslessUnlimited ? null : "no-address");

  /** The client's address as a keyed hash, the only form that is stored; null when it is not limited. */
  const addressHash = (request: Request) => {
    const key = addressKey(request);
    return key === null
      ? null
      : createHmac("sha256", config.secret)
          .update(`address:${key}`)
          .digest("base64url");
  };

  const limits = createAbuseLimits({ usage: config.usage, now });

  const limitAddress = (
    name: keyof typeof ADDRESS_LIMITS,
    request: Request,
  ) => {
    const key = addressKey(request);
    if (key !== null && !byAddress[name].allow(key)) throw slowDown();
  };

  const limitMember = (name: keyof typeof MEMBER_LIMITS, memberId: string) => {
    if (!byMember[name].allow(memberId)) throw slowDown();
  };

  const memberIdFrom = (request: Request, code: string) =>
    verifySeatToken(
      config.secret,
      code,
      readCookie(request.headers.get("cookie"), seatCookieName(code)),
      now(),
    );

  const screenIdFrom = (request: Request, code: string) =>
    verifySeatToken(
      config.secret,
      playerTokenScope(code),
      readCookie(request.headers.get("cookie"), playerCookieName(code)),
      now(),
    );

  const withSeat = (body: unknown, code: string, memberId: string) => {
    const expiresAt = now() + SEAT_TOKEN_TTL_SECONDS * 1000;
    const token = signSeatToken(config.secret, code, memberId, expiresAt);
    return Response.json(body, {
      headers: {
        ...NO_STORE,
        "Set-Cookie": seatCookie(code, token, config.secureCookies),
      },
    });
  };

  const guard = async (work: () => Promise<Response>) => {
    try {
      return await work();
    } catch (error) {
      return errorResponse(error);
    }
  };

  /**
   * `guard` for a request about one party: `work` gets its code and this browser's member id. An address
   * that keeps asking for parties that do not exist is refused, except by browsers with a seat (a member's,
   * or a linked screen's player seat), so a guesser on the party's Wi-Fi cannot shut out the people already
   * in, nor the TV.
   */
  const forParty = (
    request: Request,
    raw: string,
    work: (code: string, memberId: string | null) => Promise<Response>,
  ) =>
    guard(async () => {
      const code = roomCode(raw);
      const memberId = memberIdFrom(request, code);
      const seated = Boolean(memberId || screenIdFrom(request, code));
      if (!seated) await limits.checkMisses(addressHash(request));
      try {
        return await work(code, memberId);
      } catch (error) {
        // A browser with a seat is not guessing: its party has ended, as it has for everyone on that Wi-Fi.
        if (!seated && error instanceof ApiError && error.code === "no-room")
          await limits.miss(addressHash(request));
        throw error;
      }
    });

  /** `forParty` for browsers with a seat only: anyone else is refused before any work is done. */
  const forMember = (
    request: Request,
    raw: string,
    work: (code: string, memberId: string) => Promise<Response>,
  ) =>
    forParty(request, raw, async (code, memberId) => {
      if (!memberId)
        throw new ApiError(403, "not-in-room", "Join the party first.");
      return work(code, memberId);
    });

  const json = (body: unknown) => Response.json(body, { headers: NO_STORE });
  const nothing = () => new Response(null, { status: 204, headers: NO_STORE });

  return {
    create: (request) =>
      guard(async () => {
        const address = addressHash(request);
        const refund = await limits.create(address);
        try {
          const { code, memberId, view } = await service.create(address);
          return withSeat(view, code, memberId);
        } catch (error) {
          // No place for it: no party was started.
          await refund();
          throw error;
        }
      }),

    join: (request, raw) =>
      forParty(request, raw, async (code, memberId) => {
        const name = parseJoin(await readJson(request));
        let refund: Refund = async () => {};
        try {
          const seat = await service.join(code, name, memberId, async () => {
            limitAddress("join", request);
            refund = await limits.join(code, addressHash(request));
          });
          return withSeat(seat.view, code, seat.memberId);
        } catch (error) {
          // A full party or a name that will not do: nobody new got in.
          await refund();
          throw error;
        }
      }),

    view: (request, raw) =>
      forParty(request, raw, async (code, memberId) => {
        limitAddress("view", request);
        const since = new URL(request.url).searchParams.get("since");
        const view = await service.view(
          code,
          memberId,
          since && /^\d{1,9}$/.test(since) ? Number(since) : undefined,
          screenIdFrom(request, code),
        );
        if (!("unchanged" in view)) return json(view);
        return new Response(null, {
          status: 204,
          headers: {
            ...NO_STORE,
            [SCREEN_LOST_HEADER]: view.screenLost ? "1" : "0",
          },
        });
      }),

    add: (request, raw) =>
      forMember(request, raw, async (code, memberId) => {
        limitAddress("add", request);
        limitMember("add", memberId);
        const link = parseAdd(await readJson(request));
        return json(await service.addLink(code, memberId, link));
      }),

    search: (request, raw) =>
      forMember(request, raw, async (code, memberId) => {
        limitAddress("search", request);
        limitMember("search", memberId);
        const query = new URL(request.url).searchParams.get("q") ?? "";
        const tracks = await service.search(
          code,
          memberId,
          query,
          addressHash(request),
        );
        return json({ tracks });
      }),

    command: (request, raw) =>
      forMember(request, raw, async (code, memberId) => {
        limitAddress("command", request);
        const command = parseCommand(await readJson(request));
        const view = await service.command(code, memberId, command);
        return view ? json(view) : nothing();
      }),

    player: (request, raw) =>
      guard(async () => {
        const code = roomCode(raw);
        limitAddress("command", request);
        const seats = [
          screenIdFrom(request, code),
          memberIdFrom(request, code),
        ];
        if (!seats.some(Boolean))
          throw new ApiError(403, "not-in-room", "Join the party first.");
        await service.player(code, seats, parsePlayer(await readJson(request)));
        return nothing();
      }),

    pair: (request) =>
      guard(async () => {
        await limits.pair(addressHash(request));
        const { code, screenId, expiresAt } = await service.pair();
        // Twice the code's life: a screen linked in the code's last moment still collects its seat.
        const token = signSeatToken(
          config.secret,
          SCREEN_TOKEN_SCOPE,
          screenId,
          expiresAt + PAIRING_TTL_MS,
        );
        return Response.json(
          {
            state: "waiting",
            code,
            expiresAt,
            key: screenKey(config.secret, screenId),
          },
          {
            headers: {
              ...NO_STORE,
              "Set-Cookie": seatCookie(
                "",
                token,
                config.secureCookies,
                SCREEN_COOKIE,
                (2 * PAIRING_TTL_MS) / 1000,
              ),
            },
          },
        );
      }),

    pairing: (request) =>
      guard(async () => {
        limitAddress("view", request);
        const screenId = verifySeatToken(
          config.secret,
          SCREEN_TOKEN_SCOPE,
          readCookie(request.headers.get("cookie"), SCREEN_COOKIE),
          now(),
        );
        const state = screenId && (await service.pairing(screenId));
        if (!screenId || !state)
          throw new ApiError(
            404,
            "no-pairing",
            "This screen's code has run out. It shows a new one.",
          );
        if (state.state === "waiting")
          return json({ ...state, key: screenKey(config.secret, screenId) });
        const expiresAt = now() + SEAT_TOKEN_TTL_SECONDS * 1000;
        const token = signSeatToken(
          config.secret,
          playerTokenScope(state.room),
          screenId,
          expiresAt,
        );
        return Response.json(state, {
          headers: {
            ...NO_STORE,
            "Set-Cookie": seatCookie(
              state.room,
              token,
              config.secureCookies,
              playerCookieName(state.room),
            ),
          },
        });
      }),

    link: (request, raw) =>
      forMember(request, raw, async (code, memberId) => {
        // Scanned tries are not counted in the database, so this keeps them from being free.
        limitAddress("command", request);
        const { code: screenCode, key } = parseScreenCode(
          await readJson(request),
        );
        let refund: Refund = async () => {};
        try {
          const view = await service.linkScreen(
            code,
            memberId,
            screenCode,
            key === undefined
              ? {
                  admit: async (creator) => {
                    const address = addressHash(request);
                    refund = await limits.link(
                      code,
                      address,
                      // Parties from before creators were recorded: whoever asks.
                      creator ?? address,
                    );
                  },
                }
              : {
                  scanned: (screenId) =>
                    isScreenKey(config.secret, screenId, key),
                },
          );
          await refund();
          return json(view);
        } catch (error) {
          // Only a wrong code counts, not a server that was too busy to move the music.
          if (!(error instanceof ApiError && error.code === "no-screen"))
            await refund();
          throw error;
        }
      }),
  };
}
