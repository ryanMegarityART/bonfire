import { randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { applyCommand, join, newParty } from "@/core";
import { testTrack } from "@/core/testing";
import { createDatabase, type Database } from "./db/client";
import { DrizzleStore } from "./drizzle-store";
import { DrizzleUsageStore } from "./drizzle-usage-store";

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
      await db.execute(
        sql`truncate bonfire.rooms, bonfire.seats, bonfire.counters, bonfire.searches`,
      );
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

    it("deletes idle parties", async () => {
      for (const code of ["BCDFGH", "HJKMNP"])
        await store.create(newParty(code, "h"));
      await age("BCDFGH", 1_000_000);
      await store.markSeen("BCDFGH", ["h"], new Date());
      expect(await store.count()).toBe(2);
      expect(await store.deleteIdle(new Date(Date.now() - 500_000))).toBe(1);
      expect(await store.get("BCDFGH")).toBeNull();
      expect(await store.lastSeen("BCDFGH")).toEqual(new Map());
      await store.delete("HJKMNP");
      await store.delete("HJKMNP");
      expect(await store.count()).toBe(0);
    });

    it("makes room only with parties never used, stalest first", async () => {
      const track = testTrack("a");
      const add = { type: "add", itemId: "i", track } as const;
      const parties = {
        STALE: newParty("STALE", "h"),
        STALER: newParty("STALER", "h"),
        OPEN: newParty("OPEN", "h"),
        GUEST: join(newParty("GUEST", "h"), "a", ""),
        SONG: applyCommand(newParty("SONG", "h"), "h", add, 0),
        STARTED: applyCommand(
          newParty("STARTED", "h"),
          "h",
          { type: "start" },
          0,
        ),
        FRESH: newParty("FRESH", "h"),
      };
      for (const p of Object.values(parties)) await store.create(p);
      for (const code of Object.keys(parties))
        if (code !== "FRESH") await age(code, 1_000_000);
      await age("STALER", 2_000_000);
      await store.markSeen("OPEN", ["h"], new Date());
      const before = new Date(Date.now() - 500_000);
      expect(await store.deleteUnused(before, 1)).toBe(1);
      expect(await store.get("STALER")).toBeNull();
      expect(await store.deleteUnused(before, 10)).toBe(1);
      expect(await store.get("STALE")).toBeNull();
      expect(await store.count()).toBe(5);
    });

    it("remembers when members were last seen, without touching the party", async () => {
      await store.create(party);
      const [early, late] = [new Date(1_000), new Date(2_000)];
      await store.markSeen("BCDFGH", ["a", "b"], early);
      await store.markSeen("BCDFGH", ["b"], late);
      await store.markSeen("BCDFGH", [], late);
      await store.markSeen("HJKMNP", ["a"], late);
      expect(await store.lastSeen("BCDFGH")).toEqual(
        new Map([
          ["a", early],
          ["b", late],
        ]),
      );
      expect(await store.lastSeen("HJKMNP")).toEqual(new Map());
      expect(await store.version("BCDFGH", new Date(0))).toBe(0);
    });

    it("counts up to a limit, also under a burst, and starts over", async () => {
      const usage = new DrizzleUsageStore(db);
      const [now, end] = [new Date(1_000), new Date(2_000)];
      const burst = await Promise.all(
        Array.from({ length: 8 }, () => usage.take("k", 5, now, end)),
      );
      expect(burst.filter(Boolean)).toHaveLength(5);
      expect(await usage.take("other", 5, now, end)).toBe(true);
      await usage.giveBack("k");
      await usage.giveBack("nothing counted");
      expect(await usage.take("k", 5, now, end)).toBe(true);
      expect(await usage.take("k", 5, now, end)).toBe(false);
      const next = new Date(3_000);
      expect(await usage.take("k", 1, end, next)).toBe(true);
      expect(await usage.take("k", 1, end, next)).toBe(false);
      await usage.deleteExpired(end);
      expect(await usage.take("k", 1, end, next)).toBe(false);
      await usage.deleteExpired(next);
      expect(await usage.take("k", 1, end, next)).toBe(true);
    });

    it("saves searches until they expire", async () => {
      const usage = new DrizzleUsageStore(db);
      const [now, end] = [new Date(1_000), new Date(2_000)];
      await usage.saveSearch("abba", [], end);
      await usage.saveSearch("abba", [testTrack("a")], end);
      expect(await usage.savedSearch("abba", now)).toEqual([testTrack("a")]);
      expect(await usage.savedSearch("abba", end)).toBeNull();
      expect(await usage.savedSearch("queen", now)).toBeNull();
      await usage.deleteExpired(end);
      expect(await usage.savedSearch("abba", now)).toBeNull();
    });
  },
);
