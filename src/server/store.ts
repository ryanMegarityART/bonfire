import { isUnused, type Party } from "@/core";

/** A stored party, its optimistic-concurrency version (every save adds one) and its last change. */
export interface StoredParty {
  party: Party;
  version: number;
  updatedAt: Date;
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
  /** Deletes one party; nothing happens when it is already gone. */
  delete(code: string): Promise<void>;
  /** Deletes parties not changed since `before`; returns how many. */
  deleteIdle(before: Date): Promise<number>;
  /**
   * Deletes at most `limit` parties that were never used (`isUnused`) and have neither changed nor been
   * looked at by a member since `before`, stalest first; returns how many.
   */
  deleteUnused(before: Date, limit: number): Promise<number>;
  /**
   * Deletes at most `limit` parties of addresses that started more than `keep` of those stored: from the
   * address with the most first, and its least recently changed first. Parties where nobody (member or
   * linked screen) has been seen since `seenSince` all go before any other. Each address keeps its `keep`
   * most recently changed ones, and parties with no known creator stay. Returns how many.
   */
  deleteCrowding(keep: number, limit: number, seenSince: Date): Promise<number>;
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

  async deleteUnused(before: Date, limit: number) {
    const unused = [...this.rows]
      .filter(
        ([code, row]) =>
          row.updatedAt < before &&
          isUnused(row.party) &&
          !this.seenSince(code, before),
      )
      .sort(([, a], [, b]) => a.updatedAt.getTime() - b.updatedAt.getTime())
      .slice(0, limit);
    for (const [code] of unused) await this.delete(code);
    return unused.length;
  }

  async deleteCrowding(keep: number, limit: number, seenSince: Date) {
    const held = new Map<string, { code: string; at: number }[]>();
    for (const [code, creator] of this.creators) {
      const at = this.rows.get(code)!.updatedAt.getTime();
      held.set(creator, [...(held.get(creator) ?? []), { code, at }]);
    }
    const crowding = [...held.values()]
      .flatMap((parties) =>
        parties
          .sort((a, b) => b.at - a.at)
          .slice(keep)
          .map((party) => ({
            ...party,
            held: parties.length,
            live: this.seenSince(party.code, seenSince),
          })),
      )
      .sort(
        (a, b) =>
          Number(a.live) - Number(b.live) || b.held - a.held || a.at - b.at,
      )
      .slice(0, limit);
    for (const { code } of crowding) await this.delete(code);
    return crowding.length;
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
