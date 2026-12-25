import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

/** The Drizzle database handle used by DrizzleStore. */
export type Database = ReturnType<typeof createDatabase>;

/**
 * Connects to Postgres at `url`. `prepare: false` because the shared project's transaction pooler (port
 * 6543) cannot hold prepared statements; `max: 3` is the shared-project limit per app instance.
 */
export function createDatabase(url: string) {
  return drizzle(
    postgres(url, {
      prepare: false,
      max: 3,
      // Serverless instances sleep; the pooler drops idle connections, and reusing a dropped one stalls.
      idle_timeout: 20,
      connect_timeout: 10,
    }),
    { schema },
  );
}
