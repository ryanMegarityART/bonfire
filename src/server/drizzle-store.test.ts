import { sql } from "drizzle-orm";
import { beforeEach, expect, it } from "vitest";
import { applyCommand, join, newParty } from "@/core";
import { testTrack } from "@/core/testing";
import { DrizzleStore } from "./drizzle-store";
import { describeWithPostgres } from "./postgres-testing";

describeWithPostgres("DrizzleStore", (database) => {
  let store: DrizzleStore;
  beforeEach(() => {
    store = new DrizzleStore(database());
  });

  /** Makes `code` look unchanged for `age` ms. */
  async function age(code: string, ms: number) {
    const at = new Date(Date.now() - ms).toISOString();
    await database().execute(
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
    await store.create(join(join(party, "a", "Ada"), "b", "Ben"));
    const [early, late] = [new Date(1_000), new Date(2_000)];
    await store.markSeen("BCDFGH", ["a", "b"], early);
    await store.markSeen("BCDFGH", ["b"], late);
    await store.markSeen("BCDFGH", [], late);
    await store.markSeen("BCDFGH", ["not a member"], late);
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
});
