import { and, eq, gt, gte, lte, sql } from "drizzle-orm";
import type { Track } from "@/core";
import type { Database } from "./db/client";
import { counters, searches } from "./db/schema";
import type { UsageStore } from "./usage-store";

/** Postgres-backed UsageStore (tables bonfire.counters and bonfire.searches). */
export class DrizzleUsageStore implements UsageStore {
  constructor(private readonly db: Database) {}

  async take(
    key: string,
    limit: number,
    now: Date,
    expiresAt: Date,
  ): Promise<boolean> {
    const expired = sql`${counters.expiresAt} <= ${now.toISOString()}::timestamptz`;
    // One statement, so simultaneous requests cannot pass the limit. No row comes back when it is reached.
    const taken = await this.db
      .insert(counters)
      .values({ key, count: 1, expiresAt })
      .onConflictDoUpdate({
        target: counters.key,
        set: {
          count: sql`case when ${expired} then 1 else ${counters.count} + 1 end`,
          expiresAt: sql`case when ${expired} then excluded.expires_at else ${counters.expiresAt} end`,
        },
        setWhere: sql`${expired} or ${counters.count} < ${limit}`,
      })
      .returning({ key: counters.key });
    return taken.length > 0;
  }

  async usedUp(key: string, limit: number, now: Date): Promise<boolean> {
    const rows = await this.db
      .select({ key: counters.key })
      .from(counters)
      .where(
        and(
          eq(counters.key, key),
          gt(counters.expiresAt, now),
          gte(counters.count, limit),
        ),
      );
    return rows.length > 0;
  }

  async giveBack(key: string): Promise<void> {
    await this.db
      .update(counters)
      .set({ count: sql`${counters.count} - 1` })
      .where(and(eq(counters.key, key), gt(counters.count, 0)));
  }

  async savedSearch(query: string, now: Date): Promise<Track[] | null> {
    const [row] = await this.db
      .select({ tracks: searches.tracks })
      .from(searches)
      .where(and(eq(searches.query, query), gt(searches.expiresAt, now)));
    return row?.tracks ?? null;
  }

  async saveSearch(
    query: string,
    tracks: Track[],
    expiresAt: Date,
  ): Promise<void> {
    await this.db
      .insert(searches)
      .values({ query, tracks, expiresAt })
      .onConflictDoUpdate({
        target: searches.query,
        set: { tracks, expiresAt },
      });
  }

  async deleteExpired(now: Date): Promise<void> {
    await this.db.delete(counters).where(lte(counters.expiresAt, now));
    await this.db.delete(searches).where(lte(searches.expiresAt, now));
  }
}
