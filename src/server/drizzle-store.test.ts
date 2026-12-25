import { randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { join, newParty } from "@/core";
import { createDatabase, type Database } from "./db/client";
import { DrizzleStore } from "./drizzle-store";

/**
 * DrizzleStore against a real Postgres: TEST_DATABASE_URL, default the local server CI and a dev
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
    `Skipping the DrizzleStore Postgres tests: ${skipReason}. Set REQUIRE_PG=1 to fail instead.\n`,
  );

describe.skipIf(skipReason !== null)(
  skipReason
    ? `DrizzleStore (real Postgres): skipped, ${skipReason}`
    : "DrizzleStore (real Postgres)",
  () => {
    const name = `bonfire_test_${randomBytes(6).toString("hex")}`;
    const admin = postgres(ADMIN_URL, { max: 1, onnotice: () => {} });
    let db: Database;
    let store: DrizzleStore;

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
        store = new DrizzleStore(db);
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
      await db.execute(sql`truncate bonfire.rooms`);
    });

    /** Makes `code` look unchanged for `age` ms. */
    async function age(code: string, ms: number) {
      const at = new Date(Date.now() - ms).toISOString();
      await db.execute(
        sql`update bonfire.rooms set updated_at = ${at}::timestamptz where code = ${code}`,
      );
    }
    const party = newParty("BCDFGH", "h");

    it("creates a party once and reads it back", async () => {
      expect(await store.create(party)).toBe(true);
      expect(await store.create(newParty("BCDFGH", "other"))).toBe(false);
      expect(await store.get("BCDFGH")).toMatchObject({ party, version: 0 });
      expect(await store.get("BCDFGH")).toHaveProperty(
        "updatedAt",
        expect.any(Date),
      );
      expect(await store.version("BCDFGH", new Date(0))).toBe(0);
      expect(await store.get("HJKMNP")).toBeNull();
      expect(await store.version("HJKMNP", new Date(0))).toBeNull();
      const later = new Date(Date.now() + 60_000);
      expect(await store.version("BCDFGH", later)).toBeNull();
    });

    it("saves only over the version that was read", async () => {
      await store.create(party);
      const changed = join(party, "a", "Ada");
      const saves = await Promise.all([
        store.save(0, changed),
        store.save(0, join(party, "b", "Ben")),
      ]);
      expect(saves.filter((v) => v !== null)).toEqual([1]);
      expect((await store.get("BCDFGH"))?.party.members).toHaveLength(2);
      expect(await store.save(1, changed)).toBe(2);
    });

    it("deletes idle parties, stalest first up to a limit", async () => {
      const codes = ["BCDFGH", "HJKMNP", "RSTVWX", "ZZZZZZ"];
      for (const [i, code] of codes.entries()) {
        await store.create(newParty(code, "h"));
        await age(code, (codes.length - 1 - i) * 1_000_000);
      }
      const cutoff = new Date(Date.now() - 500_000);
      expect(await store.count()).toBe(4);
      expect(await store.deleteIdle(cutoff, 1)).toBe(1);
      expect(await store.get("BCDFGH")).toBeNull();
      expect(await store.deleteIdle(cutoff)).toBe(2);
      expect(await store.count()).toBe(1);
      expect(await store.get("ZZZZZZ")).not.toBeNull();
    });
  },
);
