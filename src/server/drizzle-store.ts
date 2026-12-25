import { and, asc, count, eq, gte, inArray, lt, sql } from "drizzle-orm";
import type { Party } from "@/core";
import type { Database } from "./db/client";
import { rooms } from "./db/schema";
import type { PartyStore, StoredParty } from "./store";

/** Postgres-backed PartyStore (table bonfire.rooms). */
export class DrizzleStore implements PartyStore {
  constructor(private readonly db: Database) {}

  async get(code: string): Promise<StoredParty | null> {
    const [row] = await this.db
      .select({
        party: rooms.data,
        version: rooms.version,
        updatedAt: rooms.updatedAt,
      })
      .from(rooms)
      .where(eq(rooms.code, code));
    return row ?? null;
  }

  async version(code: string, since: Date): Promise<number | null> {
    const [row] = await this.db
      .select({ version: rooms.version })
      .from(rooms)
      .where(and(eq(rooms.code, code), gte(rooms.updatedAt, since)));
    return row?.version ?? null;
  }

  async create(party: Party): Promise<boolean> {
    const inserted = await this.db
      .insert(rooms)
      .values({ code: party.code, data: party })
      .onConflictDoNothing()
      .returning({ code: rooms.code });
    return inserted.length > 0;
  }

  async save(expectedVersion: number, party: Party): Promise<number | null> {
    const [row] = await this.db
      .update(rooms)
      .set({
        data: party,
        version: sql`${rooms.version} + 1`,
        updatedAt: new Date(),
      })
      .where(
        and(eq(rooms.code, party.code), eq(rooms.version, expectedVersion)),
      )
      .returning({ version: rooms.version });
    return row?.version ?? null;
  }

  async count(): Promise<number> {
    const [row] = await this.db.select({ value: count() }).from(rooms);
    return row?.value ?? 0;
  }

  async deleteIdle(before: Date, limit?: number): Promise<number> {
    if (limit === undefined) {
      const deleted = await this.db
        .delete(rooms)
        .where(lt(rooms.updatedAt, before))
        .returning({ code: rooms.code });
      return deleted.length;
    }
    // Locks the chosen rows: Postgres rechecks updated_at after a wait, so a party saved just before
    // is left alone.
    const stalest = this.db
      .select({ code: rooms.code })
      .from(rooms)
      .where(lt(rooms.updatedAt, before))
      .orderBy(asc(rooms.updatedAt))
      .limit(limit)
      .for("update", { skipLocked: true });
    const deleted = await this.db
      .delete(rooms)
      .where(inArray(rooms.code, stalest))
      .returning({ code: rooms.code });
    return deleted.length;
  }
}
