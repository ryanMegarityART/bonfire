import { sizeOf, type Party } from "@/core";

/** A stored party, its optimistic-concurrency version (every save adds one) and its last change. */
export interface StoredParty {
  party: Party;
  version: number;
  updatedAt: Date;
  /** Hashed address that started it; null or absent when unknown. */
  creator?: string | null;
  /** Where the player last said it was; kept apart from the party, so saving it changes no version. */
  position?: PlayPosition | null;
  /** When the linked screen (party.screen) last said it was there; null when unknown or no screen. */
  screenHeardAt?: Date | null;
}

/** What a poll needs to know without loading the party. */
export interface PartyPulse {
  version: number;
  /** As StoredParty.screenHeardAt. */
  screenHeardAt: Date | null;
}

/** How far into a song the player was, and when it said so. */
export interface PlayPosition {
  itemId: string;
  seconds: number;
  /** The song's length in seconds, when the player knew it. */
  duration?: number;
  /** Epoch ms, server clock. */
  at: number;
}

/** A screen waiting to be linked to a party, known by the short code it shows. */
export interface Pairing {
  /** Six digits, typed on the host's phone or carried by the QR code. */
  code: string;
  /** The screen's seat id, which becomes its player seat in the party it is linked to. */
  screenId: string;
  expiresAt: Date;
  /** The party it was linked to; null while it waits. */
  room: string | null;
}

/** Where parties live: Postgres in production (DrizzleStore), memory in tests and database-less dev. */
export interface PartyStore {
  get(code: string): Promise<StoredParty | null>;
  /**
   * Just the version and when its screen was last heard from, so a poll that finds nothing new stays cheap;
   * null when there is no such party, or it has not changed since `since` (it has expired).
   */
  pulse(code: string, since: Date): Promise<PartyPulse | null>;
  /**
   * Inserts a new party at version 0; false when the code is taken. `creator` is the hashed address that
   * started it, null when unknown.
   */
  create(party: Party, creator?: string | null): Promise<boolean>;
  /** Saves `party` if the stored version is still `expectedVersion`; the new version, or null on a conflict. */
  save(expectedVersion: number, party: Party): Promise<number | null>;
  /** How many parties are stored. */
  count(): Promise<number>;
  /** How many of them the (hashed) address `creator` started and were changed at or after `since`. */
  countStartedBy(creator: string, since: Date): Promise<number>;
  /** Deletes one party; nothing happens when it is already gone. */
  delete(code: string): Promise<void>;
  /** Deletes parties not changed since `before`; returns how many. */
  deleteIdle(before: Date): Promise<number>;
  /**
   * Deletes at most `limit` parties that are not in use: those neither changed nor looked at (by a member or
   * the linked screen) since `idleSince`, or, for empty ones (`sizeOf` 0), since `emptyIdleSince`. Empty
   * ones go first and the fullest last; among equals, the least recently changed first. Returns how many.
   */
  deleteLeastUsed(
    limit: number,
    since: { idleSince: Date; emptyIdleSince: Date },
  ): Promise<number>;
  /** Records that these members' browsers were here at `at`. Skips ids that are not in the party (any more). */
  markSeen(code: string, memberIds: string[], at: Date): Promise<void>;
  /**
   * Records that the party's linked screen was here at `at`; nothing happens unless `screenId` is the
   * screen that plays party `code` now.
   */
  markScreenSeen(code: string, screenId: string, at: Date): Promise<void>;
  /**
   * When each member was last seen, by member id; members never marked are missing. It may also hold the
   * linked screen's id, which is no member.
   */
  lastSeen(code: string): Promise<Map<string, Date>>;
  /** Remembers where the player is in the current song. Nothing happens when the party is gone. */
  savePosition(code: string, position: PlayPosition): Promise<void>;
  /** Stores a new pairing; false when an unexpired one already has its code. */
  createPairing(pairing: Pairing): Promise<boolean>;
  /** The pairing of this screen, expired or not; null when there is none. */
  pairingFor(screenId: string): Promise<Pairing | null>;
  /** The screen id of the waiting pairing with this code, unexpired at `now`; null when there is none. */
  waitingPairing(code: string, now: Date): Promise<string | null>;
  /**
   * Links the waiting, unexpired pairing with this code to party `room`, once only, and keeps it until
   * `expiresAt` so the screen can collect its seat. Returns its screen id, or null when no pairing
   * qualifies.
   */
  linkPairing(
    code: string,
    room: string,
    now: Date,
    expiresAt: Date,
  ): Promise<string | null>;
  /** Deletes pairings that expired before `before`; returns how many. */
  deleteExpiredPairings(before: Date): Promise<number>;
}

/** In-memory PartyStore. Copies in and out, so callers cannot change stored state by accident. */
export class MemoryStore implements PartyStore {
  private readonly rows = new Map<string, StoredParty>();
  private readonly seen = new Map<string, Map<string, Date>>();
  private readonly positions = new Map<string, PlayPosition>();
  private readonly creators = new Map<string, string>();
  private readonly pairings = new Map<string, Pairing>();

  constructor(private readonly now: () => number = Date.now) {}

  async get(code: string) {
    const row = this.rows.get(code);
    return row
      ? structuredClone({
          ...row,
          creator: this.creators.get(code) ?? null,
          position: this.positions.get(code) ?? null,
          screenHeardAt: this.screenHeardAt(code),
        })
      : null;
  }

  async pulse(code: string, since: Date) {
    const row = this.rows.get(code);
    return row && row.updatedAt >= since
      ? { version: row.version, screenHeardAt: this.screenHeardAt(code) }
      : null;
  }

  async create(party: Party, creator: string | null = null) {
    if (this.rows.has(party.code)) return false;
    if (creator !== null) this.creators.set(party.code, creator);
    this.put(party, 0);
    return true;
  }

  async save(expectedVersion: number, party: Party) {
    if (this.rows.get(party.code)?.version !== expectedVersion) return null;
    this.put(party, expectedVersion + 1);
    return expectedVersion + 1;
  }

  async count() {
    return this.rows.size;
  }

  async countStartedBy(creator: string, since: Date) {
    return [...this.rows].filter(
      ([code, row]) =>
        this.creators.get(code) === creator && row.updatedAt >= since,
    ).length;
  }

  async delete(code: string) {
    this.rows.delete(code);
    this.seen.delete(code);
    this.positions.delete(code);
    this.creators.delete(code);
  }

  async deleteIdle(before: Date) {
    const idle = [...this.rows].filter(([, row]) => row.updatedAt < before);
    for (const [code] of idle) await this.delete(code);
    return idle.length;
  }

  async deleteLeastUsed(
    limit: number,
    { idleSince, emptyIdleSince }: { idleSince: Date; emptyIdleSince: Date },
  ) {
    const leastUsed = [...this.rows]
      .map(([code, { party, updatedAt }]) => ({
        code,
        updatedAt,
        size: sizeOf(party),
      }))
      .filter(({ code, updatedAt, size }) => {
        const since = size === 0 ? emptyIdleSince : idleSince;
        return updatedAt < since && !this.seenSince(code, since);
      })
      .sort(
        (a, b) =>
          a.size - b.size || a.updatedAt.getTime() - b.updatedAt.getTime(),
      )
      .slice(0, limit);
    for (const { code } of leastUsed) await this.delete(code);
    return leastUsed.length;
  }

  async markSeen(code: string, memberIds: string[], at: Date) {
    const members = this.rows.get(code)?.party.members;
    if (!members) return;
    const seen = this.seen.get(code) ?? new Map<string, Date>();
    for (const id of memberIds)
      if (members.some((m) => m.id === id)) seen.set(id, at);
    this.seen.set(code, seen);
  }

  async markScreenSeen(code: string, screenId: string, at: Date) {
    const row = this.rows.get(code);
    if (!row || row.party.screen?.id !== screenId) return;
    const seen = this.seen.get(code) ?? new Map<string, Date>();
    seen.set(screenId, at);
    this.seen.set(code, seen);
  }

  async lastSeen(code: string) {
    return new Map(this.seen.get(code));
  }

  async savePosition(code: string, position: PlayPosition) {
    if (this.rows.has(code)) this.positions.set(code, { ...position });
  }

  async createPairing(pairing: Pairing) {
    const taken = this.pairings.get(pairing.code);
    if (taken && taken.expiresAt.getTime() >= this.now()) return false;
    this.pairings.set(pairing.code, structuredClone(pairing));
    return true;
  }

  async pairingFor(screenId: string) {
    const found = [...this.pairings.values()].find(
      (p) => p.screenId === screenId,
    );
    return found ? structuredClone(found) : null;
  }

  async waitingPairing(code: string, now: Date) {
    const pairing = this.pairings.get(code);
    return pairing && pairing.room === null && pairing.expiresAt > now
      ? pairing.screenId
      : null;
  }

  async linkPairing(code: string, room: string, now: Date, expiresAt: Date) {
    const pairing = this.pairings.get(code);
    if (!pairing || pairing.room !== null || pairing.expiresAt <= now)
      return null;
    this.pairings.set(code, { ...pairing, room, expiresAt });
    return pairing.screenId;
  }

  async deleteExpiredPairings(before: Date) {
    const expired = [...this.pairings].filter(([, p]) => p.expiresAt < before);
    for (const [code] of expired) this.pairings.delete(code);
    return expired.length;
  }

  /** Whether anyone in this party, or its screen, was seen at or after `since`. */
  private seenSince(code: string, since: Date): boolean {
    return [...(this.seen.get(code)?.values() ?? [])].some((at) => at >= since);
  }

  private screenHeardAt(code: string): Date | null {
    const screen = this.rows.get(code)?.party.screen;
    return (screen && this.seen.get(code)?.get(screen.id)) || null;
  }

  private put(party: Party, version: number) {
    this.rows.set(party.code, {
      party: structuredClone(party),
      version,
      updatedAt: new Date(this.now()),
    });
  }
}
