import {
  applyCommand,
  checkCanAdd,
  checkMayRejoin,
  guestsWithoutSongs,
  hasVotes,
  join,
  MAX_MEMBERS,
  newParty,
  playerSeat,
  randomInt,
  requireHost,
  requireMember,
  viewFor,
  withoutGuest,
  withoutScreen,
  type LookupFailure,
  type Party,
  type PartyCommand,
  type PartyView,
  type ProviderRegistry,
  type Rng,
  type Track,
} from "@/core";
import { generateRoomCode } from "@/lib/room-code";
import { ROOM_IDLE_LIMIT_MS } from "./cleanup";
import { ApiError } from "./errors";
import type { SongSearch } from "./song-search";
import type { PartyStore, PlayPosition } from "./store";

/** What the API sends a browser: its view of the party, plus facts about the server. */
export interface RoomView extends PartyView {
  /** Whether this server can search for songs (it has a YouTube API key). */
  canSearch: boolean;
  /**
   * For the browser that plays the music: where the current song had got to, by now, so a new player
   * carries on from there. Null for everyone else, and when nothing is known.
   */
  position: { itemId: string; seconds: number } | null;
  /**
   * A linked screen plays the music but has not been heard from for SCREEN_LOST_MS: it may be off, asleep or
   * off the Wi-Fi. Absent from servers older than this field.
   */
  screenLost: boolean;
}

/** A poll's answer when the party is still at the version the browser has. */
export interface Unchanged {
  unchanged: true;
  /** As RoomView.screenLost, which can change without a new version. */
  screenLost: boolean;
}

/**
 * The commands a browser sends as they are; adding a song goes through `addLink`, and a screen is linked
 * through `linkScreen`. `end` is the host ending the party, which deletes it; `play-here` moves the music
 * back to the host's own browser.
 */
export type ClientCommand =
  | Exclude<PartyCommand, { type: "add" } | { type: "move-player" }>
  | { type: "end" }
  | { type: "play-here" };

/**
 * What a linked screen may tell the party: what its player did. `release` is the screen letting go of the
 * music (someone chose "Show a new code" on it), which goes back to the host's browser.
 */
export type PlayerCommand =
  | Extract<PartyCommand, { type: "advance" } | { type: "pause" }>
  | { type: "position"; itemId: string; seconds: number; duration?: number }
  | { type: "release" };

/** A screen's pairing as the screen sees it. */
export type PairingState =
  | { state: "waiting"; code: string; expiresAt: number }
  | { state: "linked"; room: string };

/** How long a screen's code can be used, and how long a linked screen has to collect its seat. */
export const PAIRING_TTL_MS = 10 * 60 * 1000;

/** Digits in a screen's code: easy on a phone's number pad, and only good for 10 minutes. */
export const PAIRING_CODE_LENGTH = 6;

/**
 * A linked screen asks for the party every few seconds; after this long without a word, the host and guests
 * are told it seems lost.
 */
export const SCREEN_LOST_MS = 30 * 1000;

/** How often a screen's polls are written down: well inside SCREEN_LOST_MS, without a write per poll. */
export const SCREEN_SEEN_EVERY_MS = 10 * 1000;

/** A remembered position is trusted for this long; after that a new player starts the song again. */
export const POSITION_TRUSTED_MS = 6 * 60 * 60 * 1000;

/** Everything the service needs from outside, injected so tests can fake it. */
export interface ServiceDeps {
  store: PartyStore;
  providers: ProviderRegistry;
  /** Null when there is no API key: search is off and its box hidden. */
  search: SongSearch | null;
  rng: Rng;
  now: () => number;
  /** Unguessable ids for members and queue items; they must not contain dots (see seat-token.ts). */
  newId: () => string;
  /** Waits between retries. Default: setTimeout. */
  sleep?: (ms: number) => Promise<void>;
  /** Most parties stored at once. Default: MAX_ROOMS. */
  maxRooms?: number;
}

/**
 * Most parties stored at once, across all servers: keeps the shared database small if someone scripts
 * creates. Counting and creating are separate steps, so a burst can pass it by a few.
 */
export const MAX_ROOMS = 1000;

/**
 * Most parties stored at once that were started from one address, so no address holds a large share of
 * MAX_ROOMS. Mobile networks put many people behind one address, hence not fewer. As there, a burst can pass
 * it by a few.
 */
export const MAX_ROOMS_PER_ADDRESS = 30;

/**
 * At the cap, a new party takes the place of one that is not in use. A party with guests or songs counts as in
 * use for this long after anyone last changed it or had it open, and is never removed to make room before.
 */
export const IN_USE_MS = 6 * 60 * 60 * 1000;

/** The same for a party with no guests and no songs, which make room before all others. */
export const EMPTY_IN_USE_MS = 30 * 60 * 1000;

/** In a full party, a guest with no songs or votes gives up their seat after this long without polling. */
export const SEAT_IDLE_MS = 5 * 60 * 1000;

/** The same for a guest who has voted but has no songs: their votes count for a good while after they left. */
export const VOTER_IDLE_MS = 30 * 60 * 1000;

/** How often a member's polls are written down: often enough for SEAT_IDLE_MS, without a write per poll. */
export const MARK_SEEN_EVERY_MS = 60 * 1000;

/** How often a save is retried when another phone changed the party at the same moment. */
export const MAX_ATTEMPTS = 12;

/** Longest search text sent on. */
export const MAX_QUERY_LENGTH = 100;

const LOOKUP_ERRORS: Record<LookupFailure, ApiError> = {
  "not-found": new ApiError(
    404,
    "song-not-found",
    "YouTube has no video at that link. It may be private or deleted.",
  ),
  "not-playable": new ApiError(
    409,
    "song-not-playable",
    "The owner of that video doesn't let it play outside YouTube. Try another upload of the song.",
  ),
  unavailable: new ApiError(
    502,
    "lookup-failed",
    "YouTube isn't answering right now. Try again in a moment.",
  ),
};

/** What keeps TV codes from being guessed: a proof that the phone scanned the screen, or a limit on tries. */
export type LinkCheck =
  /** The phone scanned the screen's QR code: whether what it holds belongs to this screen. */
  | { scanned: (screenId: string) => boolean }
  /**
   * The code was typed: the rate limit, run before the code is looked at. `creator` is the hashed address
   * that started the party, null when unknown.
   */
  | { admit: (creator: string | null) => Promise<void> };

/** The party API, independent of HTTP. Throws ApiError or PartyError with a message for the person. */
export interface RoomService {
  /**
   * Creates a party hosted by a new member. `creator` is the caller's hashed address, if known; one that has
   * MAX_ROOMS_PER_ADDRESS parties already is refused.
   */
  create(
    creator?: string | null,
  ): Promise<{ code: string; memberId: string; view: RoomView }>;
  /**
   * Joins as a guest, name optional. A browser that is already a member gets its place back; `admit`
   * (the rate limit) runs once, and only for newcomers. Someone the host removed has to wait a while.
   */
  join(
    code: string,
    name: string,
    memberId: string | null,
    admit?: () => Promise<void>,
  ): Promise<{ memberId: string; view: RoomView }>;
  /**
   * The party as this member sees it, or `Unchanged` when it is still at version `since`. `screenId` is the
   * screen seat this browser holds for the party, if any; its polls tell the party the screen is there.
   */
  view(
    code: string,
    memberId: string | null,
    since?: number,
    screenId?: string | null,
  ): Promise<RoomView | Unchanged>;
  /** Adds the song behind a pasted link. */
  addLink(
    code: string,
    memberId: string | null,
    link: string,
  ): Promise<RoomView>;
  /** Songs matching `query`, for members of the party only. `address` is the caller's hashed address. */
  search(
    code: string,
    memberId: string | null,
    query: string,
    address: string | null,
  ): Promise<Track[]>;
  /** Applies a command; null when it ended the party, so there is nothing left to show. */
  command(
    code: string,
    memberId: string | null,
    command: ClientCommand,
  ): Promise<RoomView | null>;
  /**
   * What the player did, from a browser holding these seats (a screen's player seat, the member seat):
   * the one that plays is used, else the host's. Positions from a browser that does not play are refused.
   */
  player(
    code: string,
    seats: (string | null)[],
    command: PlayerCommand,
  ): Promise<void>;
  /** A new pairing for a screen, with its own new seat id. */
  pair(): Promise<{ code: string; screenId: string; expiresAt: number }>;
  /** The pairing of this screen; null when it has none or it has expired. */
  pairing(screenId: string): Promise<PairingState | null>;
  /**
   * Moves party `code`'s music to the screen showing `screenCode`, for the host only. The code works once
   * and only while it is fresh, and is used up only when the party has moved. `check` runs once the caller
   * is known to be the host.
   */
  linkScreen(
    code: string,
    memberId: string | null,
    screenCode: string,
    check?: LinkCheck,
  ): Promise<RoomView>;
}

/** Builds the service. */
export function createRoomService(deps: ServiceDeps): RoomService {
  const { store, providers, now, newId } = deps;
  const sleep =
    deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));

  const view = (
    party: Party,
    version: number,
    memberId: string | null,
    screenId: string | null = null,
    position: PlayPosition | null = null,
    screenHeardAt: Date | null = null,
  ): RoomView => {
    const seen = viewFor(party, version, memberId, screenId);
    return {
      ...seen,
      canSearch: deps.search !== null,
      position: seen.isPlayer ? positionNow(party, position) : null,
      screenLost: Boolean(party.screen) && isLost(screenHeardAt),
    };
  };

  /** Whether a screen last heard at `heardAt` is lost; one never heard (linked before this) is not. */
  const isLost = (heardAt: Date | null | undefined) =>
    heardAt ? now() - heardAt.getTime() > SCREEN_LOST_MS : false;

  /** Where the current song has got to by now, going by the player's last report. */
  const positionNow = (party: Party, position: PlayPosition | null) => {
    if (!position || position.itemId !== party.current?.id) return null;
    const elapsed = now() - position.at;
    if (elapsed < 0 || elapsed > POSITION_TRUSTED_MS) return null;
    const seconds = position.seconds + (party.paused ? 0 : elapsed / 1000);
    // Past the end, the old player stopped without saying so: start the song again rather than skip it.
    if (position.duration !== undefined && seconds >= position.duration)
      return null;
    return { itemId: position.itemId, seconds: Math.floor(seconds) };
  };

  const expiredBefore = () => new Date(now() - ROOM_IDLE_LIMIT_MS);

  async function load(code: string) {
    const stored = await store.get(code);
    // Expired parties are gone at once, not only when the daily cleanup deletes them.
    if (!stored || stored.updatedAt < expiredBefore())
      throw new ApiError(
        404,
        "no-room",
        `There is no party ${code} now. It may have ended or made room for a new one. If you typed the code, check it on the big screen.`,
      );
    return stored;
  }

  /**
   * Loads, changes and saves the party, trying again when someone else saved first. When the change pauses
   * or resumes the song, where it had got to is saved with it, so paused time never counts as played.
   */
  async function update(
    code: string,
    change: (party: Party) => Party | Promise<Party>,
  ): Promise<{ party: Party; version: number }> {
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
      // Backs off up to 250 ms, with jitter so phones that clashed once do not clash in step.
      if (attempt > 0)
        await sleep(Math.min(250, 10 * 2 ** attempt) * (0.5 + Math.random()));
      const { party, version, position } = await load(code);
      const next = await change(party);
      if (next === party) return { party, version };
      const saved = await store.save(version, next);
      if (saved !== null) {
        await notePause(party, next, position ?? null);
        return { party: next, version: saved };
      }
    }
    throw new ApiError(503, "busy", "Lots happening at once. Try again.");
  }

  /** Fixes the position at the moment of a pause, and restarts its clock at the moment of a resume. */
  async function notePause(
    before: Party,
    after: Party,
    position: PlayPosition | null,
  ): Promise<void> {
    if (
      before.paused === after.paused ||
      !position ||
      !after.current ||
      before.current?.id !== after.current.id ||
      position.itemId !== after.current.id
    )
      return;
    const elapsed = Math.max(0, now() - position.at) / 1000;
    const seconds = position.seconds + (before.paused ? 0 : elapsed);
    try {
      await store.savePosition(after.code, {
        ...position,
        seconds:
          position.duration === undefined
            ? seconds
            : Math.min(seconds, position.duration),
        at: now(),
      });
    } catch (error) {
      // The song then carries on from a little further on, as before this was recorded.
      console.error(`could not note the pause in party ${after.code}:`, error);
    }
  }

  /** Refuses an address that has all the parties it may have; expired ones do not count. */
  async function checkMayStart(creator: string | null): Promise<void> {
    if (creator === null) return;
    const started = await store.countStartedBy(creator, expiredBefore());
    if (started >= MAX_ROOMS_PER_ADDRESS)
      throw new ApiError(
        429,
        "slow-down",
        "Too many parties started from this network are still open. End one you no longer need, or switch between Wi-Fi and mobile data.",
      );
  }

  async function makeSpace(): Promise<void> {
    const over = (await store.count()) - (deps.maxRooms ?? MAX_ROOMS) + 1;
    if (over <= 0) return;
    const deleted = await store.deleteLeastUsed(over, {
      idleSince: new Date(now() - IN_USE_MS),
      emptyIdleSince: new Date(now() - EMPTY_IN_USE_MS),
    });
    if (deleted < over)
      throw new ApiError(
        503,
        "too-many-rooms",
        "There are too many parties going right now. Try again in a few minutes.",
      );
  }

  const markedAt = new Map<string, number>();

  /** Notes that this member's browser is here. Never fails the request it is part of. */
  async function markSeen(code: string, memberId: string): Promise<void> {
    const key = `${code}.${memberId}`;
    const t = now();
    if (t - (markedAt.get(key) ?? -Infinity) < MARK_SEEN_EVERY_MS) return;
    markedAt.set(key, t);
    // Keep the map from growing without bound: drop entries that no longer save a write.
    if (markedAt.size > 10_000)
      for (const [k, at] of markedAt)
        if (t - at >= MARK_SEEN_EVERY_MS) markedAt.delete(k);
    try {
      // Awaited: a serverless function may be frozen as soon as it has answered.
      await store.markSeen(code, [memberId], new Date(t));
    } catch (error) {
      markedAt.delete(key);
      console.error(`could not note who is in party ${code}:`, error);
    }
  }

  const screenMarkedAt = new Map<string, number>();

  /** Notes that this party's linked screen is here, if `screenId` is it. Never fails the request. */
  async function markScreenSeen(code: string, screenId: string): Promise<void> {
    const key = `${code}.${screenId}`;
    const t = now();
    if (t - (screenMarkedAt.get(key) ?? -Infinity) < SCREEN_SEEN_EVERY_MS)
      return;
    screenMarkedAt.set(key, t);
    if (screenMarkedAt.size > 10_000)
      for (const [k, at] of screenMarkedAt)
        if (t - at >= SCREEN_SEEN_EVERY_MS) screenMarkedAt.delete(k);
    try {
      await store.markScreenSeen(code, screenId, new Date(t));
    } catch (error) {
      screenMarkedAt.delete(key);
      console.error(`could not note the screen of party ${code}:`, error);
    }
  }

  /**
   * A full party with one seat freed, if a guest without songs has been away long enough: first those
   * without votes, then those who only voted. Never throws: when it cannot tell who is away, everyone stays
   * and the party is simply full.
   */
  async function freeSeat(party: Party): Promise<Party> {
    const candidates = guestsWithoutSongs(party);
    let seen: Map<string, Date>;
    try {
      seen = await store.lastSeen(party.code);
    } catch (error) {
      console.error(`could not look up who is in party ${party.code}:`, error);
      return party;
    }
    // Nothing known about them (they joined before this was recorded): their time starts now.
    const unknown = candidates.filter(({ id }) => !seen.has(id));
    await store
      .markSeen(
        party.code,
        unknown.map(({ id }) => id),
        new Date(now()),
      )
      .catch((error: unknown) =>
        console.error(`could not note who is in party ${party.code}:`, error),
      );
    const [longestAway] = candidates
      .map(({ id }) => ({
        id,
        at: seen.get(id)?.getTime() ?? Infinity,
        voted: hasVotes(party, id),
      }))
      .filter(
        ({ at, voted }) => at < now() - (voted ? VOTER_IDLE_MS : SEAT_IDLE_MS),
      )
      .sort((a, b) => Number(a.voted) - Number(b.voted) || a.at - b.at);
    return longestAway ? withoutGuest(party, longestAway.id) : party;
  }

  return {
    async create(creator = null) {
      // First, so a refused address never makes another party go.
      await checkMayStart(creator);
      await makeSpace();
      const hostId = newId();
      for (let attempt = 0; attempt < 10; attempt++) {
        const party = newParty(generateRoomCode(deps.rng), hostId);
        if (await store.create(party, creator))
          return {
            code: party.code,
            memberId: hostId,
            view: view(party, 0, hostId),
          };
      }
      throw new ApiError(
        503,
        "no-code",
        "Could not find a free party code. Try again.",
      );
    },

    async join(code, name, memberId, admit = async () => {}) {
      let admitted = false;
      let seat = memberId;
      const newcomerId = newId();
      const { party, version } = await update(code, async (p) => {
        if (p.members.some((m) => m.id === memberId)) return p;
        checkMayRejoin(p, memberId, now());
        if (!admitted) await admit();
        admitted = true;
        seat = newcomerId;
        const full = p.members.length >= MAX_MEMBERS;
        return join(full ? await freeSeat(p) : p, newcomerId, name);
      });
      await markSeen(code, seat!);
      return { memberId: seat!, view: view(party, version, seat) };
    },

    async view(code, memberId, since, screenId = null) {
      if (memberId) await markSeen(code, memberId);
      if (screenId) await markScreenSeen(code, screenId);
      if (since !== undefined) {
        const pulse = await store.pulse(code, expiredBefore());
        if (pulse?.version === since)
          return { unchanged: true, screenLost: isLost(pulse.screenHeardAt) };
      }
      const { party, version, position, screenHeardAt } = await load(code);
      return view(
        party,
        version,
        memberId,
        screenId,
        position ?? null,
        screenHeardAt,
      );
    },

    async addLink(code, memberId, link) {
      const found = providers.resolve(link);
      if (!found)
        throw new ApiError(
          400,
          "bad-link",
          "That isn't a link to one YouTube video. In YouTube, tap Share, then Copy link, and paste it here.",
        );
      const { provider, trackId } = found;
      // Before the lookup, so only members with room for a song can make the server call YouTube.
      const { party } = await load(code);
      checkCanAdd(party, memberId, { provider: provider.id, id: trackId });
      const result = await provider.lookup(trackId);
      if (!result.ok) throw LOOKUP_ERRORS[result.reason];
      const itemId = newId();
      const saved = await update(code, (p) =>
        applyCommand(
          p,
          memberId,
          { type: "add", itemId, track: result.track },
          now(),
        ),
      );
      return view(saved.party, saved.version, memberId);
    },

    async search(code, memberId, query, address) {
      const text = query.trim();
      if (!deps.search)
        throw new ApiError(
          404,
          "no-search",
          "Search is switched off here. Paste a YouTube link instead.",
        );
      if (text.length < 2 || text.length > MAX_QUERY_LENGTH)
        throw new ApiError(
          400,
          "bad-query",
          `Type between 2 and ${MAX_QUERY_LENGTH} characters to search.`,
        );
      requireMember((await load(code)).party, memberId);
      try {
        return await deps.search.search(text, { code, address });
      } catch (error) {
        if (error instanceof ApiError) throw error;
        console.error("song search failed:", error);
        throw new ApiError(
          502,
          "search-failed",
          "Search isn't working right now. Paste a YouTube link instead.",
        );
      }
    },

    async command(code, memberId, command) {
      if (command.type === "end") {
        requireHost((await load(code)).party, memberId);
        await store.delete(code);
        return null;
      }
      const change: PartyCommand =
        command.type === "play-here"
          ? { type: "move-player", screenId: null }
          : command;
      const { party, version } = await update(code, (p) =>
        applyCommand(p, memberId, change, now()),
      );
      return view(party, version, memberId);
    },

    async player(code, seats, command) {
      const held = seats.filter((seat): seat is string => seat !== null);
      // A browser may hold an old screen's seat and the host's: the one that plays now counts.
      const pick = (party: Party) =>
        held.find((seat) => seat === playerSeat(party)) ??
        held.find((seat) => seat === party.hostId) ??
        held[0] ??
        null;
      for (const seat of held) await markScreenSeen(code, seat);
      if (command.type === "release") {
        await update(code, (p) => {
          const seat = held.find((id) => id === p.screen?.id) ?? null;
          return withoutScreen(p, seat);
        });
        return;
      }
      if (command.type !== "position") {
        await update(code, (p) => applyCommand(p, pick(p), command, now()));
        return;
      }
      const { party } = await load(code);
      if (pick(party) !== playerSeat(party))
        throw new ApiError(
          403,
          "not-player",
          "The music plays somewhere else now.",
        );
      // About a song that has already gone: nothing to remember.
      if (party.current?.id !== command.itemId) return;
      await store.savePosition(code, {
        itemId: command.itemId,
        seconds: command.seconds,
        duration: command.duration,
        at: now(),
      });
    },

    async pair() {
      const expiresAt = now() + PAIRING_TTL_MS;
      const screenId = newId();
      for (let attempt = 0; attempt < 10; attempt++) {
        let code = "";
        for (let i = 0; i < PAIRING_CODE_LENGTH; i++)
          code += String(randomInt(deps.rng, 10));
        const pairing = {
          code,
          screenId,
          expiresAt: new Date(expiresAt),
          room: null,
        };
        if (await store.createPairing(pairing))
          return { code, screenId, expiresAt };
      }
      throw new ApiError(
        503,
        "no-code",
        "Could not find a free TV code. Try again.",
      );
    },

    async pairing(screenId) {
      const found = await store.pairingFor(screenId);
      if (!found || found.expiresAt.getTime() <= now()) return null;
      return found.room
        ? { state: "linked", room: found.room }
        : {
            state: "waiting",
            code: found.code,
            expiresAt: found.expiresAt.getTime(),
          };
    },

    async linkScreen(
      code,
      memberId,
      screenCode,
      check = { admit: async () => {} },
    ) {
      // The host's seat first, so a guest who scanned the TV cannot use up its code, nor the tries.
      const { party, creator } = await load(code);
      requireHost(party, memberId);
      if ("admit" in check) await check.admit(creator ?? null);
      const noScreen = new ApiError(
        404,
        "no-screen",
        "No TV is showing that code. Check the code on the TV: it changes every 10 minutes.",
      );
      const screenId = await store.waitingPairing(screenCode, new Date(now()));
      // The same answer for a wrong key as for a wrong code, so it tells nothing about the code.
      if (!screenId || ("scanned" in check && !check.scanned(screenId)))
        throw noScreen;
      // The party moves first and the code is used up after, so a party that could not be changed leaves
      // the code working; if someone else used the code in between, the party moves back.
      let before: string | null = null;
      const moved = await update(code, (p) => {
        before = p.screen?.id ?? null;
        return applyCommand(
          p,
          memberId,
          { type: "move-player", screenId },
          now(),
        );
      });
      const claimed = await store
        .linkPairing(
          screenCode,
          code,
          new Date(now()),
          new Date(now() + PAIRING_TTL_MS),
        )
        .catch((error: unknown) => {
          console.error(`could not use up TV code for party ${code}:`, error);
          return null;
        });
      if (claimed !== screenId) {
        await update(code, (p) =>
          p.screen?.id === screenId
            ? applyCommand(
                p,
                memberId,
                { type: "move-player", screenId: before },
                now(),
              )
            : p,
        );
        throw noScreen;
      }
      await markScreenSeen(code, screenId);
      return view(moved.party, moved.version, memberId);
    },
  };
}
