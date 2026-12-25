import { isUnused, type Party } from "@/core";

/** A stored party, its optimistic-concurrency version (every save adds one) and its last change. */
export interface StoredParty {
  party: Party;
  version: number;
  updatedAt: Date;
}

/** Where parties live: Postgres in production (DrizzleStore), memory in tests and database-less dev. */
export interface PartyStore {
  get(code: string): Promise<StoredParty | null>;
  /**
   * Just the version, so a poll that finds nothing new stays cheap; null when there is no such party, or
   * it has not changed since `since` (it has expired).
   */
  version(code: string, since: Date): Promise<number | null>;
  /** Inserts a new party at version 0; false when the code is taken. */
  create(party: Party): Promise<boolean>;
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
  /** Records that these members' browsers were here at `at`. Skips ids that are not in the party (any more). */
  markSeen(code: string, memberIds: string[], at: Date): Promise<void>;
  /** When each member was last seen, by member id; members never marked are missing. */
  lastSeen(code: string): Promise<Map<string, Date>>;
}

/** In-memory PartyStore. Copies in and out, so callers cannot change stored state by accident. */
export class MemoryStore implements PartyStore {
  private readonly rows = new Map<string, StoredParty>();
  private readonly seen = new Map<string, Map<string, Date>>();

  constructor(private readonly now: () => number = Date.now) {}

  async get(code: string) {
    const row = this.rows.get(code);
    return row ? structuredClone(row) : null;
  }

  async version(code: string, since: Date) {
    const row = this.rows.get(code);
    return row && row.updatedAt >= since ? row.version : null;
  }

  async create(party: Party) {
    if (this.rows.has(party.code)) return false;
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
  }

  async deleteIdle(before: Date) {
    const idle = [...this.rows].filter(([, row]) => row.updatedAt < before);
    for (const [code] of idle) await this.delete(code);
    return idle.length;
  }

  async deleteUnused(before: Date, limit: number) {
    const seenSince = (code: string) =>
      [...(this.seen.get(code)?.values() ?? [])].some((at) => at >= before);
    const unused = [...this.rows]
      .filter(
        ([code, row]) =>
          row.updatedAt < before && isUnused(row.party) && !seenSince(code),
      )
      .sort(([, a], [, b]) => a.updatedAt.getTime() - b.updatedAt.getTime())
      .slice(0, limit);
    for (const [code] of unused) await this.delete(code);
    return unused.length;
  }

  async markSeen(code: string, memberIds: string[], at: Date) {
    const members = this.rows.get(code)?.party.members;
    if (!members) return;
    const seen = this.seen.get(code) ?? new Map<string, Date>();
    for (const id of memberIds)
      if (members.some((m) => m.id === id)) seen.set(id, at);
    this.seen.set(code, seen);
  }

  async lastSeen(code: string) {
    return new Map(this.seen.get(code));
  }

  private put(party: Party, version: number) {
    this.rows.set(party.code, {
      party: structuredClone(party),
      version,
      updatedAt: new Date(this.now()),
    });
  }
}
