import {
  index,
  integer,
  jsonb,
  pgSchema,
  text,
  timestamp,
} from "drizzle-orm/pg-core";
import type { Party } from "@/core";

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
