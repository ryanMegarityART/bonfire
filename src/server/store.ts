import type { Party } from "@/core";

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
  /** Deletes parties not changed since `before`, stalest first, at most `limit`; returns how many. */
  deleteIdle(before: Date, limit?: number): Promise<number>;
}

/** In-memory PartyStore. Copies in and out, so callers cannot change stored state by accident. */
export class MemoryStore implements PartyStore {
  private readonly rows = new Map<string, StoredParty>();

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

  async deleteIdle(before: Date, limit = Infinity) {
    const idle = [...this.rows]
      .filter(([, row]) => row.updatedAt < before)
      .sort(([, a], [, b]) => a.updatedAt.getTime() - b.updatedAt.getTime())
      .slice(0, limit);
    for (const [code] of idle) this.rows.delete(code);
    return idle.length;
  }

  private put(party: Party, version: number) {
    this.rows.set(party.code, {
      party: structuredClone(party),
      version,
      updatedAt: new Date(this.now()),
    });
  }
}
