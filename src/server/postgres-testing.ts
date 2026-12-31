import { randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe } from "vitest";
import { createDatabase, type Database } from "./db/client";

/**
 * Tests against a real Postgres: TEST_DATABASE_URL, default the local server CI and a dev
 * machine run. Each run makes its own throwaway database there and drops it after, so it never sees
 * real rooms. Only ever localhost: any other host fails the file. The tests skip only when no server
 * answers (connection refused, or the host name is not found); any other error fails them, and
 * REQUIRE_PG=1 (for CI and anywhere Postgres must be checked) turns that skip into a failure too.
 */
const ADMIN_URL =
  process.env.TEST_DATABASE_URL ||
  "postgres://postgres:postgres@localhost:5432/postgres";
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);
/** Error codes that mean "no Postgres here", the only reasons to skip. */
const NO_SERVER = new Set(["ECONNREFUSED", "ENOTFOUND"]);

/** The error codes of `error` and, for a failed connect to several addresses, of each attempt. */
function errorCodes(error: unknown): string[] {
  if (typeof error !== "object" || error === null) return [];
  const { code, errors } = error as { code?: unknown; errors?: unknown };
  return [
    ...(typeof code === "string" ? [code] : []),
    ...(Array.isArray(errors) ? errors.flatMap(errorCodes) : []),
  ];
}

/** Why the tests skip (no server answers), or null to run them; throws for anything else. */
async function unavailable(): Promise<string | null> {
  let url: URL;
  try {
    url = new URL(ADMIN_URL);
  } catch {
    throw new Error("TEST_DATABASE_URL is not a valid URL");
  }
  if (!LOCAL_HOSTS.has(url.hostname))
    throw new Error(
      `TEST_DATABASE_URL points at ${url.hostname}; these tests only run against localhost`,
    );
  const probe = postgres(ADMIN_URL, { max: 1, connect_timeout: 2 });
  try {
    await probe`select 1`;
    return null;
  } catch (error) {
    const codes = errorCodes(error);
    if (codes.length > 0 && codes.every((code) => NO_SERVER.has(code)))
      return `no Postgres at ${url.hostname}:${url.port || 5432} (start one, or set TEST_DATABASE_URL)`;
    throw error;
  } finally {
    await probe.end({ timeout: 1 });
  }
}

const skipReason = await unavailable();
if (skipReason && process.env.REQUIRE_PG === "1")
  throw new Error(`REQUIRE_PG=1, but ${skipReason}`);
// Written straight to stderr: vitest does not show console output from a file whose tests all skip.
if (skipReason)
  process.stderr.write(
    `Skipping Postgres tests: ${skipReason}. Set REQUIRE_PG=1 to fail instead.\n`,
  );

/**
 * `describe` with a migrated database of its own, emptied before each test. `tests` gets a function that
 * returns the database; call it inside the tests.
 */
export function describeWithPostgres(
  title: string,
  tests: (database: () => Database) => void,
): void {
  const suffix = skipReason ? `: skipped, ${skipReason}` : "";
  describe.skipIf(skipReason !== null)(
    `${title} (real Postgres)${suffix}`,
    () => {
      const name = `bonfire_test_${randomBytes(6).toString("hex")}`;
      const admin = postgres(ADMIN_URL, { max: 1, onnotice: () => {} });
      let db: Database;

      beforeAll(async () => {
        await admin.unsafe(`create database ${name}`);
        try {
          const url = new URL(ADMIN_URL);
          url.pathname = `/${name}`;
          db = createDatabase(url.toString());
          await migrate(db, {
            migrationsFolder: "drizzle",
            migrationsSchema: "bonfire_meta",
          });
        } catch (error) {
          // Never leave a half-made test database behind, even if afterAll does not get to run.
          await db?.$client.end({ timeout: 1 });
          await admin.unsafe(`drop database if exists ${name} with (force)`);
          throw error;
        }
      });

      afterAll(async () => {
        await db?.$client.end({ timeout: 1 });
        await admin.unsafe(`drop database if exists ${name} with (force)`);
        await admin.end({ timeout: 1 });
      });

      beforeEach(async () => {
        await db.execute(
          sql`truncate bonfire.rooms, bonfire.seats, bonfire.counters, bonfire.searches, bonfire.pairings`,
        );
      });

      tests(() => db);
    },
  );
}
