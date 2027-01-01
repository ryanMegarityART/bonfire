import type { Track } from "@/core";

/** What is counted and cached across all servers: Postgres in production, memory in tests and dev. */
export interface UsageStore {
  /**
   * Counts one use of `key` if fewer than `limit` have been counted; false when they are used up. The first
   * use sets when the count starts over (`expiresAt`).
   */
  take(
    key: string,
    limit: number,
    now: Date,
    expiresAt: Date,
  ): Promise<boolean>;
  /** Whether `limit` uses of `key` have been counted by `now`; counts nothing. */
  usedUp(key: string, limit: number, now: Date): Promise<boolean>;
  /**
   * Takes back one use of `key` that came to nothing. Does nothing when none are
   * counted. Put the period in the key (such as the date), so it cannot reach into the next one.
   */
  giveBack(key: string): Promise<void>;
  /** The saved results of `query`, or null when there are none or they have expired. */
  savedSearch(query: string, now: Date): Promise<Track[] | null>;
  /** Saves results until `expiresAt`, replacing earlier ones. */
  saveSearch(query: string, tracks: Track[], expiresAt: Date): Promise<void>;
  /** Deletes counters and searches that have expired. */
  deleteExpired(now: Date): Promise<void>;
}

/** In-memory UsageStore. */
export class MemoryUsageStore implements UsageStore {
  private readonly counters = new Map<
    string,
    { count: number; expiresAt: Date }
  >();
  private readonly searches = new Map<
    string,
    { tracks: Track[]; expiresAt: Date }
  >();

  async take(key: string, limit: number, now: Date, expiresAt: Date) {
    const counter = this.counters.get(key);
    if (!counter || counter.expiresAt <= now) {
      this.counters.set(key, { count: 1, expiresAt });
      return true;
    }
    if (counter.count >= limit) return false;
    counter.count++;
    return true;
  }

  async usedUp(key: string, limit: number, now: Date) {
    const counter = this.counters.get(key);
    return Boolean(
      counter && counter.expiresAt > now && counter.count >= limit,
    );
  }

  async giveBack(key: string) {
    const counter = this.counters.get(key);
    if (counter && counter.count > 0) counter.count--;
  }

  async savedSearch(query: string, now: Date) {
    const saved = this.searches.get(query);
    return saved && saved.expiresAt > now ? saved.tracks : null;
  }

  async saveSearch(query: string, tracks: Track[], expiresAt: Date) {
    this.searches.set(query, { tracks, expiresAt });
  }

  async deleteExpired(now: Date) {
    for (const rows of [this.counters, this.searches])
      for (const [key, { expiresAt }] of rows)
        if (expiresAt <= now) rows.delete(key);
  }
}
