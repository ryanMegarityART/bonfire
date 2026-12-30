import {
  index,
  integer,
  jsonb,
  pgSchema,
  primaryKey,
  text,
  timestamp,
} from "drizzle-orm/pg-core";
import type { Party, Track } from "@/core";

/** All tables live in the `bonfire` schema (factory shared-database rule: one schema per app). */
export const bonfire = pgSchema("bonfire");

/** One row per party: the whole party as JSON, with a version for optimistic concurrency. */
export const rooms = bonfire.table(
  "rooms",
  {
    code: text("code").primaryKey(),
    version: integer("version").notNull().default(0),
    data: jsonb("data").$type<Party>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  // The cleanup job deletes by age.
  (table) => [index("rooms_updated_at_idx").on(table.updatedAt)],
);

/** When each member's browser last asked for the party. Apart from `rooms`, so polling changes no version. */
export const seats = bonfire.table(
  "seats",
  {
    code: text("code")
      .notNull()
      .references(() => rooms.code, { onDelete: "cascade" }),
    memberId: text("member_id").notNull(),
    seenAt: timestamp("seen_at", { withTimezone: true }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.code, table.memberId] })],
);

/** Usage counted across all servers, such as today's searches. Keys hold a keyed hash, never an address. */
export const counters = bonfire.table(
  "counters",
  {
    key: text("key").primaryKey(),
    count: integer("count").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (table) => [index("counters_expires_at_idx").on(table.expiresAt)],
);

/** Search results shared by all servers, by normalised query. */
export const searches = bonfire.table(
  "searches",
  {
    query: text("query").primaryKey(),
    tracks: jsonb("tracks").$type<Track[]>().notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (table) => [index("searches_expires_at_idx").on(table.expiresAt)],
);
