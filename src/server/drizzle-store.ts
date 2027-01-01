import {
  and,
  asc,
  count,
  eq,
  gte,
  inArray,
  lt,
  notExists,
  isNull,
  gt,
  sql,
} from "drizzle-orm";
import type { Party } from "@/core";
import type { Database } from "./db/client";
import { pairings, rooms, seats } from "./db/schema";
import type {
  Pairing,
  PartyPulse,
  PartyStore,
  PlayPosition,
  StoredParty,
} from "./store";

/** Postgres-backed PartyStore (tables bonfire.rooms and bonfire.seats). */
export class DrizzleStore implements PartyStore {
  constructor(private readonly db: Database) {}

  async get(code: string): Promise<StoredParty | null> {
    const [row] = await this.db
      .select({
        party: rooms.data,
        version: rooms.version,
        updatedAt: rooms.updatedAt,
        position: rooms.position,
        screenHeardAt: seats.seenAt,
      })
      .from(rooms)
      .leftJoin(seats, this.screenSeat())
      .where(eq(rooms.code, code));
    return row ?? null;
  }

  async pulse(code: string, since: Date): Promise<PartyPulse | null> {
    const [row] = await this.db
      .select({ version: rooms.version, screenHeardAt: seats.seenAt })
      .from(rooms)
      .leftJoin(seats, this.screenSeat())
      .where(and(eq(rooms.code, code), gte(rooms.updatedAt, since)));
    return row ?? null;
  }

  /** The seats row of the party's linked screen, which it shares with the members' rows. */
  private screenSeat() {
    return and(
      eq(seats.code, rooms.code),
      eq(seats.memberId, sql`${rooms.data}->'screen'->>'id'`),
    );
  }

  async create(party: Party, creator: string | null = null): Promise<boolean> {
    const inserted = await this.db
      .insert(rooms)
      .values({ code: party.code, data: party, creator })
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

  async deleteCrowding(
    keep: number,
    limit: number,
    seenSince: Date,
  ): Promise<number> {
    // Matching updated_at too, which Postgres rechecks after a wait, leaves alone a party saved just now.
    const deleted = await this.db.execute(sql`
      with held as (
        select code, updated_at,
          count(*) over (partition by creator) as held,
          row_number() over (partition by creator order by updated_at desc, code) as place
        from ${rooms}
        where creator is not null
      ), crowding as (
        select code, updated_at from held
        where place > ${keep}
        order by exists (
          select 1 from ${seats}
          where ${seats.code} = held.code and ${seats.seenAt} >= ${seenSince.toISOString()}::timestamptz
        ), held desc, updated_at
        limit ${limit}
      )
      delete from ${rooms} using crowding
      where ${rooms.code} = crowding.code and ${rooms.updatedAt} = crowding.updated_at
      returning ${rooms.code}`);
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

  async markScreenSeen(code: string, screenId: string, at: Date) {
    // Selected from rooms, so only the screen that plays the party now is recorded.
    await this.db.execute(sql`
      insert into ${seats} (code, member_id, seen_at)
      select ${rooms.code}, ${screenId}, ${at.toISOString()}::timestamptz
      from ${rooms}
      where ${rooms.code} = ${code} and ${rooms.data}->'screen'->>'id' = ${screenId}
      on conflict (code, member_id) do update set seen_at = excluded.seen_at`);
  }

  async lastSeen(code: string): Promise<Map<string, Date>> {
    const rows = await this.db
      .select({ memberId: seats.memberId, seenAt: seats.seenAt })
      .from(seats)
      .where(eq(seats.code, code));
    return new Map(rows.map((row) => [row.memberId, row.seenAt]));
  }

  async savePosition(code: string, position: PlayPosition): Promise<void> {
    // No new version and no new updated_at: a playing song is no change to the party.
    await this.db.update(rooms).set({ position }).where(eq(rooms.code, code));
  }

  async createPairing(pairing: Pairing): Promise<boolean> {
    // A code still in use is refused; an expired one is taken over.
    const rows = await this.db
      .insert(pairings)
      .values(pairing)
      .onConflictDoUpdate({
        target: pairings.code,
        set: {
          screenId: pairing.screenId,
          room: pairing.room,
          expiresAt: pairing.expiresAt,
        },
        setWhere: lt(pairings.expiresAt, new Date()),
      })
      .returning({ code: pairings.code });
    return rows.length > 0;
  }

  async pairingFor(screenId: string): Promise<Pairing | null> {
    const [row] = await this.db
      .select()
      .from(pairings)
      .where(eq(pairings.screenId, screenId));
    return row ?? null;
  }

  async waitingPairing(code: string, now: Date): Promise<string | null> {
    const [row] = await this.db
      .select({ screenId: pairings.screenId })
      .from(pairings)
      .where(
        and(
          eq(pairings.code, code),
          isNull(pairings.room),
          gt(pairings.expiresAt, now),
        ),
      );
    return row?.screenId ?? null;
  }

  async linkPairing(
    code: string,
    room: string,
    now: Date,
    expiresAt: Date,
  ): Promise<string | null> {
    // One statement, so two phones typing the same code cannot both link it.
    const [row] = await this.db
      .update(pairings)
      .set({ room, expiresAt })
      .where(
        and(
          eq(pairings.code, code),
          isNull(pairings.room),
          gt(pairings.expiresAt, now),
        ),
      )
      .returning({ screenId: pairings.screenId });
    return row?.screenId ?? null;
  }

  async deleteExpiredPairings(before: Date): Promise<number> {
    const deleted = await this.db
      .delete(pairings)
      .where(lt(pairings.expiresAt, before))
      .returning({ code: pairings.code });
    return deleted.length;
  }
}
