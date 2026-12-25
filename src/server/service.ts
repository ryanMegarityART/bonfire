import {
  applyCommand,
  checkCanAdd,
  join,
  newParty,
  requireMember,
  viewFor,
  type LookupFailure,
  type Party,
  type PartyCommand,
  type PartyView,
  type ProviderRegistry,
  type Rng,
  type SearchProvider,
  type Track,
} from "@/core";
import { generateRoomCode } from "@/lib/room-code";
import { ROOM_IDLE_LIMIT_MS } from "./cleanup";
import { ApiError } from "./errors";
import type { PartyStore } from "./store";

/** What the API sends a browser: its view of the party, plus facts about the server. */
export interface RoomView extends PartyView {
  /** Whether this server can search for songs (it has a YouTube API key). */
  canSearch: boolean;
}

/** The commands a browser sends as they are; adding a song goes through `addLink`. */
export type ClientCommand = Exclude<PartyCommand, { type: "add" }>;

/** Everything the service needs from outside, injected so tests can fake it. */
export interface ServiceDeps {
  store: PartyStore;
  providers: ProviderRegistry;
  /** Null when there is no API key: search is off and its box hidden. */
  search: SearchProvider | null;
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
export const MAX_ROOMS = 200;

/**
 * At the cap, a new party replaces the stalest one unchanged for at least this long. When every party is
 * more recent, creating is refused, so a flood of new parties cannot end one that is going.
 */
export const EVICTABLE_AFTER_MS = 4 * 60 * 60 * 1000;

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

/** The party API, independent of HTTP. Throws ApiError or PartyError with a message for the person. */
export interface RoomService {
  /** Creates a party hosted by a new member. */
  create(): Promise<{ code: string; memberId: string; view: RoomView }>;
  /**
   * Joins as a guest, name optional. A browser that is already a member gets its place back; `admit`
   * (the rate limit) runs once, and only for newcomers.
   */
  join(
    code: string,
    name: string,
    memberId: string | null,
    admit?: () => void,
  ): Promise<{ memberId: string; view: RoomView }>;
  /** The party as this member sees it, or null when it is still at version `since`. */
  view(
    code: string,
    memberId: string | null,
    since?: number,
  ): Promise<RoomView | null>;
  /** Adds the song behind a pasted link. */
  addLink(
    code: string,
    memberId: string | null,
    link: string,
  ): Promise<RoomView>;
  /** Songs matching `query`, for members of the party only. */
  search(
    code: string,
    memberId: string | null,
    query: string,
  ): Promise<Track[]>;
  command(
    code: string,
    memberId: string | null,
    command: ClientCommand,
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
  ): RoomView => ({
    ...viewFor(party, version, memberId),
    canSearch: deps.search !== null,
  });

  const expiredBefore = () => new Date(now() - ROOM_IDLE_LIMIT_MS);

  async function load(code: string) {
    const stored = await store.get(code);
    // Expired parties are gone at once, not only when the daily cleanup deletes them.
    if (!stored || stored.updatedAt < expiredBefore())
      throw new ApiError(
        404,
        "no-room",
        `There is no party ${code}. Check the code on the big screen.`,
      );
    return stored;
  }

  /** Loads, changes and saves the party, trying again when someone else saved first. */
  async function update(
    code: string,
    change: (party: Party) => Party,
  ): Promise<{ party: Party; version: number }> {
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
      // Backs off up to 250 ms, with jitter so phones that clashed once do not clash in step.
      if (attempt > 0)
        await sleep(Math.min(250, 10 * 2 ** attempt) * (0.5 + Math.random()));
      const { party, version } = await load(code);
      const next = change(party);
      if (next === party) return { party, version };
      const saved = await store.save(version, next);
      if (saved !== null) return { party: next, version: saved };
    }
    throw new ApiError(503, "busy", "Lots happening at once. Try again.");
  }

  async function makeSpace(): Promise<void> {
    const over = (await store.count()) - (deps.maxRooms ?? MAX_ROOMS) + 1;
    if (over <= 0) return;
    const idle = new Date(now() - EVICTABLE_AFTER_MS);
    if ((await store.deleteIdle(idle, over)) < over)
      throw new ApiError(
        503,
        "too-many-rooms",
        "There are too many parties going right now. Try again later.",
      );
  }

  return {
    async create() {
      await makeSpace();
      const hostId = newId();
      for (let attempt = 0; attempt < 10; attempt++) {
        const party = newParty(generateRoomCode(deps.rng), hostId);
        if (await store.create(party))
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

    async join(code, name, memberId, admit = () => {}) {
      let admitted = false;
      let seat = memberId;
      const newcomerId = newId();
      const { party, version } = await update(code, (p) => {
        if (p.members.some((m) => m.id === memberId)) return p;
        if (!admitted) admit();
        admitted = true;
        seat = newcomerId;
        return join(p, newcomerId, name);
      });
      return { memberId: seat!, view: view(party, version, seat) };
    },

    async view(code, memberId, since) {
      if (
        since !== undefined &&
        (await store.version(code, expiredBefore())) === since
      )
        return null;
      const { party, version } = await load(code);
      return view(party, version, memberId);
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

    async search(code, memberId, query) {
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
        return await deps.search.search(text);
      } catch (error) {
        console.error("song search failed:", error);
        throw new ApiError(
          502,
          "search-failed",
          "Search isn't working right now. Paste a YouTube link instead.",
        );
      }
    },

    async command(code, memberId, command) {
      const { party, version } = await update(code, (p) =>
        applyCommand(p, memberId, command, now()),
      );
      return view(party, version, memberId);
    },
  };
}
