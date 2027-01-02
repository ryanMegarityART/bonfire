import {
  hasTrack,
  inPlayOrder,
  scoreOf,
  waitingCount,
  withVote,
  type QueueItem,
  type Vote,
} from "./queue";
import type { Track } from "./track";

/*
 * The rules of a party, as pure functions from one state to the next. No I/O, no clock, no framework:
 * callers pass in ids and times. A broken rule throws PartyError.
 */

/** Songs one guest may have waiting at once. The host is not limited, so they can line up a start. */
export const MAX_WAITING_PER_GUEST = 5;
/** Songs waiting in one party. */
export const MAX_QUEUE = 100;
/** People in one party, host included. */
export const MAX_MEMBERS = 100;
/** Longest display name. */
export const MAX_NAME_LENGTH = 20;
/** How long a guest the host removed has to wait before the same browser may join again. */
export const REJOIN_WAIT_MS = 10 * 60 * 1000;
/** The player's loudest volume, and its default. */
export const MAX_VOLUME = 100;

/** Someone in the party: a random id and a display name, no account. */
export interface Member {
  id: string;
  name: string;
}

/** Why a song stopped being the current one. */
export type AdvanceReason = "ended" | "skipped" | "unplayable";

/**
 * Why the music is paused, when it was not the host's choice: "away" when the phone that plays left the
 * page (it carries on when they come back), "failing" when the player could not play several songs in a
 * row (the songs are kept until the host resumes). Absent or null: the host paused it.
 */
export type PauseReason = "away" | "failing";

/** Something everyone should be told, e.g. that a song could not be played. */
export interface Notice {
  /** The item it is about, which also tells one notice from the next. */
  itemId: string;
  kind: "unplayable";
  title: string;
  /** Epoch ms, server clock. */
  at: number;
}

/** A whole party. Stored as one JSON document. */
export interface Party {
  code: string;
  hostId: string;
  members: Member[];
  /** How many people have joined, ever: numbers the guests who give no name. */
  joined: number;
  /** False until the host presses "Start the music"; until then every song waits and can be voted on. */
  started: boolean;
  paused: boolean;
  /** Why it is paused, when the host did not choose it; absent or null otherwise. */
  pauseReason?: PauseReason | null;
  current: QueueItem | null;
  /** Waiting songs in the order they were added; play order comes from `inPlayOrder`. */
  queue: QueueItem[];
  notice: Notice | null;
  /**
   * The screen the host linked (a TV, say) that plays the music in place of the host's own browser. Absent
   * or null: the host's browser plays it, as in parties saved before screens existed.
   */
  screen?: LinkedScreen | null;
  /** The player's volume, 0 to MAX_VOLUME; absent means MAX_VOLUME. */
  volume?: number;
  /** Seats the host removed lately; each removal drops those older than REJOIN_WAIT_MS. Absent: none. */
  removed?: RemovedSeat[];
}

/** A guest's seat the host took away, and when (epoch ms, server clock). */
export interface RemovedSeat {
  id: string;
  at: number;
}

/** A screen that plays a party's music. It has its own seat: it can play, but it is no member and no host. */
export interface LinkedScreen {
  /** Its seat id, as unguessable as a member id. */
  id: string;
}

export type PartyErrorCode =
  | "not-in-room"
  | "not-host"
  | "room-full"
  | "removed"
  | "bad-name"
  | "duplicate"
  | "too-many-songs"
  | "queue-full"
  | "no-song";

/** A rule said no. `message` is written for the person who tapped. */
export class PartyError extends Error {
  constructor(
    readonly code: PartyErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "PartyError";
  }
}

/** A change someone asks for. `add` carries a track the caller has already looked up. */
export type PartyCommand =
  | { type: "add"; itemId: string; track: Track }
  | { type: "vote"; itemId: string; vote: Vote | 0 }
  | { type: "start" }
  /**
   * Pauses (with `reason` when it is not the host's choice) or resumes. Resuming with a `reason` undoes only
   * a pause made for that reason, so coming back to a page never un-pauses a pause the host chose.
   */
  | { type: "pause"; paused: boolean; reason?: PauseReason }
  /** `itemId` is the song the caller saw playing: if it has already moved on, nothing happens. */
  | { type: "advance"; itemId: string; reason: AdvanceReason }
  | { type: "remove"; itemId: string }
  /** Takes a guest out of the party, with their waiting songs and votes, and keeps them out for REJOIN_WAIT_MS. */
  | { type: "remove-guest"; memberId: string }
  /**
   * Takes everyone in `guestsWithoutVotes` out of the party, with their waiting songs and votes. Unlike
   * `remove-guest` it keeps nobody out: people who only listen are among them, and may come straight back.
   */
  | { type: "remove-guests-without-votes" }
  /** Moves the music to a linked screen, or with null back to the host's own browser. */
  | { type: "move-player"; screenId: string | null }
  /** Sets the player's volume, 0 to MAX_VOLUME. */
  | { type: "volume"; level: number };

/** A new party with its host as the only member. */
export function newParty(code: string, hostId: string): Party {
  return {
    code,
    hostId,
    members: [{ id: hostId, name: "Host" }],
    joined: 0,
    started: false,
    paused: false,
    current: null,
    queue: [],
    notice: null,
  };
}

const NAME_PATTERN = /^[\p{L}\p{M}\p{N} '’.-]+$/u;

/** Tidies an optional display name; "" when none was given. Throws PartyError when it cannot be used. */
export function cleanName(input: string): string {
  const name = input.trim().replace(/\s+/g, " ");
  if (!name) return "";
  if (name.length > MAX_NAME_LENGTH)
    throw new PartyError(
      "bad-name",
      `Names can be at most ${MAX_NAME_LENGTH} characters.`,
    );
  if (!NAME_PATTERN.test(name))
    throw new PartyError(
      "bad-name",
      "Use letters, numbers, spaces, apostrophes or hyphens in your name.",
    );
  if (name.toLowerCase() === "host")
    throw new PartyError(
      "bad-name",
      "That name is kept for the host. Pick another, or leave it empty.",
    );
  return name;
}

/** Adds a guest, named "Guest 3" and so on when they gave no name. Two guests may share a name. */
export function join(party: Party, memberId: string, name: string): Party {
  if (party.members.length >= MAX_MEMBERS)
    throw new PartyError(
      "room-full",
      `This party is full (${MAX_MEMBERS} people).`,
    );
  const joined = party.joined + 1;
  const member = { id: memberId, name: cleanName(name) || `Guest ${joined}` };
  return { ...party, joined, members: [...party.members, member] };
}

/**
 * `party` without this guest, their waiting songs and their votes; a song of theirs that is already playing
 * plays on. Returns `party` itself for the host, who cannot be removed, and for ids that are not in it.
 */
export function withoutGuest(party: Party, memberId: string): Party {
  if (memberId === party.hostId) return party;
  const members = party.members.filter((m) => m.id !== memberId);
  if (members.length === party.members.length) return party;
  return {
    ...party,
    members,
    queue: party.queue
      .filter((item) => item.addedBy !== memberId)
      .map((item) =>
        item.votes[memberId] ? withVote(item, memberId, 0) : item,
      ),
  };
}

/** Notes that the host removed this seat, and forgets those removed long enough ago. */
function withRemoved(party: Party, id: string, now: number): Party {
  const recent = (party.removed ?? []).filter((r) => !mayRejoin(r, now));
  return { ...party, removed: [...recent, { id, at: now }] };
}

const mayRejoin = (seat: RemovedSeat, now: number) =>
  now - seat.at >= REJOIN_WAIT_MS;

/** Throws "removed" when the host took `seatId` out of the party less than REJOIN_WAIT_MS ago. */
export function checkMayRejoin(
  party: Party,
  seatId: string | null,
  now: number,
): void {
  if (party.removed?.some((r) => r.id === seatId && !mayRejoin(r, now)))
    throw new PartyError(
      "removed",
      `The host took you out of this party. You can join again ${REJOIN_WAIT_MS / 60_000} minutes after that.`,
    );
}

/** Guests with no song playing or waiting. */
export function guestsWithoutSongs(party: Party): Member[] {
  const songs = party.current ? [party.current, ...party.queue] : party.queue;
  return party.members.filter(
    ({ id }) =>
      id !== party.hostId && !songs.some((item) => item.addedBy === id),
  );
}

/**
 * Guests nobody else has voted for: those with no songs, and those whose waiting songs have no up vote but
 * their own. A guest whose song is playing is never among them.
 */
export function guestsWithoutVotes(party: Party): Member[] {
  const votedFor = (id: string) =>
    party.queue.some(
      (item) =>
        item.addedBy === id &&
        Object.entries(item.votes).some(
          ([voter, vote]) => voter !== id && vote === 1,
        ),
    );
  return party.members.filter(
    ({ id }) =>
      id !== party.hostId && party.current?.addedBy !== id && !votedFor(id),
  );
}

/** Whether this member has voted on a waiting song. */
export function hasVotes(party: Party, memberId: string): boolean {
  return party.queue.some((item) => item.votes[memberId]);
}

/** How much there is in a party: its guests plus its songs, playing or waiting. 0 when it is empty. */
export function sizeOf(party: Party): number {
  return (
    party.members.length - 1 + party.queue.length + (party.current ? 1 : 0)
  );
}

/** The member with this id; throws "not-in-room" otherwise. */
export function requireMember(party: Party, memberId: string | null): Member {
  const member = party.members.find((m) => m.id === memberId);
  if (!member) throw new PartyError("not-in-room", "Join the party first.");
  return member;
}

/** Throws "not-host" (or "not-in-room") unless `memberId` is the host. */
export function requireHost(party: Party, memberId: string | null): void {
  if (requireMember(party, memberId).id !== party.hostId)
    throw new PartyError("not-host", "Only the host can do that.");
}

/** The seat that plays the music: the linked screen's, or else the host's. */
export function playerSeat(party: Party): string {
  return party.screen?.id ?? party.hostId;
}

/**
 * Throws unless `seatId` may say what the player did (a song ended, the player was paused): the host,
 * from any of their tabs, or the screen that plays the music. A screen the music has left may not.
 */
export function requireHostOrPlayer(party: Party, seatId: string | null): void {
  if (seatId !== null && seatId === party.screen?.id) return;
  requireHost(party, seatId);
}

/**
 * `party` with the music back in the host's browser, when `seatId` is the linked screen letting go of it;
 * `party` itself otherwise, so a screen the music has already left changes nothing.
 */
export function withoutScreen(party: Party, seatId: string | null): Party {
  if (seatId === null || party.screen?.id !== seatId) return party;
  return { ...party, screen: null };
}

/** Throws when `memberId` may not add `track` right now; checked before the lookup and again on saving. */
export function checkCanAdd(
  party: Party,
  memberId: string | null,
  track: Pick<Track, "provider" | "id">,
): void {
  const member = requireMember(party, memberId);
  if (party.current && hasTrack([party.current], track))
    throw new PartyError("duplicate", "That song is playing right now.");
  if (hasTrack(party.queue, track))
    throw new PartyError(
      "duplicate",
      "That song is already in the queue. Vote it up instead.",
    );
  if (party.queue.length >= MAX_QUEUE)
    throw new PartyError(
      "queue-full",
      `The queue is full (${MAX_QUEUE} songs). Try again after a few have played.`,
    );
  if (
    member.id !== party.hostId &&
    waitingCount(party.queue, member.id) >= MAX_WAITING_PER_GUEST
  )
    throw new PartyError(
      "too-many-songs",
      `You have ${MAX_WAITING_PER_GUEST} songs waiting. Add another once one has played.`,
    );
}

/** The player's volume. */
export function volumeOf(party: Party): number {
  return party.volume ?? MAX_VOLUME;
}

/** Once the music has started, the top song plays whenever nothing else does. */
function settle(party: Party): Party {
  if (!party.started || party.current || party.queue.length === 0) return party;
  const [next] = inPlayOrder(party.queue);
  return {
    ...party,
    current: next,
    paused: false,
    pauseReason: null,
    queue: party.queue.filter((item) => item.id !== next.id),
  };
}

function apply(
  party: Party,
  memberId: string | null,
  command: PartyCommand,
  now: number,
): Party {
  switch (command.type) {
    case "add": {
      checkCanAdd(party, memberId, command.track);
      const item: QueueItem = {
        id: command.itemId,
        track: command.track,
        addedBy: requireMember(party, memberId).id,
        votes: {},
      };
      return { ...party, queue: [...party.queue, item] };
    }
    case "vote": {
      const { id } = requireMember(party, memberId);
      const item = party.queue.find((i) => i.id === command.itemId);
      if (!item)
        throw new PartyError("no-song", "That song has left the queue.");
      if ((item.votes[id] ?? 0) === command.vote) return party;
      return {
        ...party,
        queue: party.queue.map((i) =>
          i === item ? withVote(i, id, command.vote) : i,
        ),
      };
    }
    case "start":
      requireHost(party, memberId);
      return party.started ? party : { ...party, started: true };
    case "pause": {
      requireHostOrPlayer(party, memberId);
      if (!party.current || party.paused === command.paused) return party;
      if (command.paused)
        return { ...party, paused: true, pauseReason: command.reason ?? null };
      if (command.reason && command.reason !== party.pauseReason) return party;
      return { ...party, paused: false, pauseReason: null };
    }
    case "advance": {
      requireHostOrPlayer(party, memberId);
      const { current } = party;
      // Two host tabs, a double tap or a retry all name the same song: only the first moves on.
      if (!current || current.id !== command.itemId) return party;
      return {
        ...party,
        current: null,
        paused: false,
        pauseReason: null,
        notice:
          command.reason === "unplayable"
            ? {
                itemId: current.id,
                kind: "unplayable",
                title: current.track.title,
                at: now,
              }
            : party.notice,
      };
    }
    case "remove": {
      requireHost(party, memberId);
      const queue = party.queue.filter((i) => i.id !== command.itemId);
      return queue.length === party.queue.length ? party : { ...party, queue };
    }
    case "remove-guest": {
      requireHost(party, memberId);
      const without = withoutGuest(party, command.memberId);
      return without === party
        ? party
        : withRemoved(without, command.memberId, now);
    }
    case "remove-guests-without-votes":
      requireHost(party, memberId);
      return guestsWithoutVotes(party).reduce(
        (rest, { id }) => withoutGuest(rest, id),
        party,
      );
    case "move-player": {
      requireHost(party, memberId);
      const { screenId } = command;
      if ((party.screen?.id ?? null) === screenId) return party;
      if (screenId === null) return { ...party, screen: null };
      // Paused only because the phone left the page (to open its camera, say): the TV carries on playing.
      const away = party.paused && party.pauseReason === "away";
      return {
        ...party,
        screen: { id: screenId },
        ...(away ? { paused: false, pauseReason: null } : {}),
      };
    }
    case "volume": {
      requireHost(party, memberId);
      const level = Math.round(
        Math.min(MAX_VOLUME, Math.max(0, command.level)),
      );
      if (!Number.isFinite(level) || level === volumeOf(party)) return party;
      return { ...party, volume: level };
    }
  }
}

/**
 * Applies `command` from `memberId` at time `now` (epoch ms). Returns `party` itself when nothing
 * changed; throws PartyError when a rule forbids it.
 */
export function applyCommand(
  party: Party,
  memberId: string | null,
  command: PartyCommand,
  now: number,
): Party {
  return settle(apply(party, memberId, command, now));
}

/** A waiting song as one phone sees it. */
export interface QueueItemView {
  id: string;
  track: Track;
  score: number;
  yourVote: Vote | 0;
  addedBy: string;
  yours: boolean;
}

/** One guest as the host sees them, with the id `remove-guest` needs. */
export interface GuestSummary {
  id: string;
  name: string;
  /** How many songs they have waiting. */
  waiting: number;
  /** Whether `remove-guests-without-votes` would take them out. */
  withoutVotes: boolean;
}

/** What one browser receives. Guests get names but no member ids. */
export interface PartyView {
  code: string;
  /** Goes up with every change; clients poll with it. */
  version: number;
  /** Whether this browser holds the host's cookie. */
  isHost: boolean;
  /** Whether this browser plays the music: the linked screen's, or else the host's. */
  isPlayer: boolean;
  /** Whether a linked screen plays the music, so the host's browser is only the remote. */
  onScreen: boolean;
  /** The player's volume, 0 to MAX_VOLUME. */
  volume: number;
  /** This browser's member, or null when it has not joined. */
  you: { name: string; waiting: number } | null;
  /** How many people have joined, not counting the host. */
  guests: number;
  /** Everyone but the host, in the order they joined. Null unless this browser is the host's. */
  guestList: GuestSummary[] | null;
  started: boolean;
  paused: boolean;
  /** Why it is paused when the host did not choose it, else null. */
  pauseReason: PauseReason | null;
  current: Pick<QueueItemView, "id" | "track" | "addedBy" | "yours"> | null;
  /** In play order. */
  queue: QueueItemView[];
  notice: Notice | null;
}

/**
 * The party as `memberId` (null for someone who has not joined) may see it. `screenId` is the screen seat
 * this browser holds, if any: a linked screen sees what a newcomer sees, and that it is the player.
 */
export function viewFor(
  party: Party,
  version: number,
  memberId: string | null,
  screenId: string | null = null,
): PartyView {
  const you = party.members.find((m) => m.id === memberId);
  const names = new Map(party.members.map((m) => [m.id, m.name]));
  const itemView = (item: QueueItem): QueueItemView => ({
    id: item.id,
    track: item.track,
    score: scoreOf(item),
    yourVote: you ? (item.votes[you.id] ?? 0) : 0,
    addedBy: names.get(item.addedBy) ?? "Someone",
    yours: item.addedBy === you?.id,
  });
  const current = party.current && itemView(party.current);
  const withoutVotes = new Set(guestsWithoutVotes(party).map(({ id }) => id));
  return {
    code: party.code,
    version,
    isHost: you?.id === party.hostId,
    isPlayer: party.screen
      ? screenId === party.screen.id
      : you?.id === party.hostId,
    onScreen: Boolean(party.screen),
    volume: volumeOf(party),
    you: you
      ? { name: you.name, waiting: waitingCount(party.queue, you.id) }
      : null,
    guests: party.members.length - 1,
    guestList:
      you?.id === party.hostId
        ? party.members
            .filter((m) => m.id !== party.hostId)
            .map(({ id, name }) => ({
              id,
              name,
              waiting: waitingCount(party.queue, id),
              withoutVotes: withoutVotes.has(id),
            }))
        : null,
    started: party.started,
    paused: party.paused,
    pauseReason: (party.paused && party.pauseReason) || null,
    current: current && {
      id: current.id,
      track: current.track,
      addedBy: current.addedBy,
      yours: current.yours,
    },
    queue: inPlayOrder(party.queue).map(itemView),
    notice: party.notice,
  };
}
