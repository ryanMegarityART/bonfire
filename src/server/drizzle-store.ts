import {
  and,
  asc,
  count,
  eq,
  gte,
  inArray,
  lt,
  notExists,
  sql,
} from "drizzle-orm";
import type { Party } from "@/core";
import type { Database } from "./db/client";
import { rooms, seats } from "./db/schema";
import type { PartyStore, StoredParty } from "./store";

/** Postgres-backed PartyStore (tables bonfire.rooms and bonfire.seats). */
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

  async delete(code: string): Promise<void> {
    await this.db.delete(rooms).where(eq(rooms.code, code));
  }

  async deleteIdle(before: Date): Promise<number> {
    const deleted = await this.db
      .delete(rooms)
      .where(lt(rooms.updatedAt, before))
      .returning({ code: rooms.code });
    return deleted.length;
  }

  async deleteUnused(before: Date, limit: number): Promise<number> {
    // Locks the chosen rows: Postgres rechecks the conditions after a wait, so a party saved just before
    // is left alone.
    const stalest = this.db
      .select({ code: rooms.code })
      .from(rooms)
      .where(
        and(
          lt(rooms.updatedAt, before),
          // The same rule as `isUnused` in the core.
          sql`(${rooms.data}->>'joined')::int = 0`,
          sql`${rooms.data}->'queue' = '[]'::jsonb`,
          sql`${rooms.data}->>'current' is null`,
          sql`${rooms.data}->>'started' = 'false'`,
          notExists(
            this.db
              .select({ one: sql`1` })
              .from(seats)
              .where(
                and(eq(seats.code, rooms.code), gte(seats.seenAt, before)),
              ),
          ),
        ),
      )
      .orderBy(asc(rooms.updatedAt))
      .limit(limit)
      .for("update", { skipLocked: true });
    const deleted = await this.db
      .delete(rooms)
      .where(inArray(rooms.code, stalest))
      .returning({ code: rooms.code });
    return deleted.length;
  }

  async markSeen(code: string, memberIds: string[], at: Date): Promise<void> {
    if (memberIds.length === 0) return;
    // Selected from rooms, so a deleted party, or someone no longer in it, adds nothing.
    await this.db.execute(sql`
      insert into ${seats} (code, member_id, seen_at)
      select ${rooms.code}, member_id, ${at.toISOString()}::timestamptz
      from ${rooms}, jsonb_array_elements_text(${JSON.stringify(memberIds)}::text::jsonb) as member_id
      where ${rooms.code} = ${code}
        and ${rooms.data}->'members' @> jsonb_build_array(jsonb_build_object('id', member_id))
      on conflict (code, member_id) do update set seen_at = excluded.seen_at`);
  }

  async lastSeen(code: string): Promise<Map<string, Date>> {
    const rows = await this.db
      .select({ memberId: seats.memberId, seenAt: seats.seenAt })
      .from(seats)
      .where(eq(seats.code, code));
    return new Map(rows.map((row) => [row.memberId, row.seenAt]));
  }
}
