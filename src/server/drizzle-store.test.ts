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
    expect((await store.pulse("BCDFGH", new Date(0)))?.version).toBe(0);
    expect(await store.get("HJKMNP")).toBeNull();
    expect(await store.pulse("HJKMNP", new Date(0))).toBeNull();
    const later = new Date(Date.now() + 60_000);
    expect(await store.pulse("BCDFGH", later)).toBeNull();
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

  it("makes room from whoever started the most, keeping each one's latest", async () => {
    // Named by who started them and how long ago they changed.
    for (const code of ["A1", "A2", "A3", "A4", "B1", "B2", "B9", "C9"]) {
      await store.create(newParty(code, "h"), code[0]);
      await age(code, Number(code[1]) * 1_000_000);
    }
    await store.create(newParty("UNKNOWN", "h"));
    await age("UNKNOWN", 20_000_000);
    const left = async () => {
      const rows = await database().execute(
        sql`select code from bonfire.rooms order by code`,
      );
      return rows.map((row) => row.code);
    };
    // Someone is in A4, and was in A3 long ago: A3 and B9 go before A4, though A4 is staler than A3.
    const since = new Date(Date.now() - 500_000);
    await store.markSeen("A4", ["h"], new Date());
    await store.markSeen("A3", ["h"], new Date(0));
    expect(await store.deleteCrowding(2, 1, since)).toBe(1);
    expect(await left()).not.toContain("A3");
    expect(await store.deleteCrowding(2, 1, since)).toBe(1);
    expect(await left()).toContain("A4");
    expect(await store.deleteCrowding(2, 10, since)).toBe(1);
    expect(await left()).toEqual(["A1", "A2", "B1", "B2", "C9", "UNKNOWN"]);
    expect(await store.deleteCrowding(2, 10, since)).toBe(0);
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
    expect((await store.pulse("BCDFGH", new Date(0)))?.version).toBe(0);
  });

  it("keeps the player's position without a new version", async () => {
    await store.create(party);
    const updatedAt = (await store.get("BCDFGH"))!.updatedAt;
    expect((await store.get("BCDFGH"))!.position).toBeNull();
    const position = { itemId: "i1", seconds: 61.5, at: 1_000 };
    await store.savePosition("BCDFGH", position);
    await store.savePosition("HJKMNP", position);
    expect(await store.get("BCDFGH")).toMatchObject({
      position,
      version: 0,
      updatedAt,
    });
    expect(await store.get("HJKMNP")).toBeNull();
  });

  it("links a waiting screen code once, only while it is fresh", async () => {
    const now = new Date();
    const later = new Date(now.getTime() + 600_000);
    const pairing = {
      code: "123456",
      screenId: "tv-1",
      expiresAt: later,
      room: null,
    };
    expect(await store.createPairing(pairing)).toBe(true);
    expect(await store.createPairing({ ...pairing, screenId: "tv-2" })).toBe(
      false,
    );
    expect(await store.pairingFor("tv-1")).toEqual(pairing);
    expect(await store.linkPairing("654321", "BCDFGH", now, later)).toBeNull();
    const longer = new Date(later.getTime() + 1_000);
    expect(await store.linkPairing("123456", "BCDFGH", now, longer)).toBe(
      "tv-1",
    );
    expect(await store.linkPairing("123456", "HJKMNP", now, longer)).toBeNull();
    expect(await store.pairingFor("tv-1")).toEqual({
      ...pairing,
      room: "BCDFGH",
      expiresAt: longer,
    });

    // An expired code cannot be linked, is taken over by a new screen, and is cleaned up.
    const past = new Date(now.getTime() - 1_000);
    await store.createPairing({
      code: "222222",
      screenId: "tv-3",
      expiresAt: past,
      room: null,
    });
    expect(await store.linkPairing("222222", "BCDFGH", now, later)).toBeNull();
    expect(
      await store.createPairing({
        code: "222222",
        screenId: "tv-4",
        expiresAt: later,
        room: null,
      }),
    ).toBe(true);
    expect(await store.pairingFor("tv-3")).toBeNull();
    await store.createPairing({
      code: "333333",
      screenId: "tv-5",
      expiresAt: past,
      room: null,
    });
    expect(await store.deleteExpiredPairings(now)).toBe(1);
    expect(await store.pairingFor("tv-4")).not.toBeNull();
  });

  it("hears only the screen that plays the party, without a new version", async () => {
    await store.create(party);
    expect(await store.pulse("BCDFGH", new Date(0))).toEqual({
      version: 0,
      screenHeardAt: null,
    });
    const at = new Date(Date.now() - 5_000);
    // No screen linked yet: nothing is recorded.
    await store.markScreenSeen("BCDFGH", "tv", at);
    expect((await store.get("BCDFGH"))?.screenHeardAt).toBeNull();
    await store.save(0, { ...party, screen: { id: "tv" } });
    await store.markScreenSeen("BCDFGH", "old-tv", at);
    expect((await store.get("BCDFGH"))?.screenHeardAt).toBeNull();
    await store.markScreenSeen("BCDFGH", "tv", at);
    expect(await store.pulse("BCDFGH", new Date(0))).toEqual({
      version: 1,
      screenHeardAt: at,
    });
    expect((await store.get("BCDFGH"))?.screenHeardAt).toEqual(at);
    // The music back with the host: no screen to hear.
    await store.save(1, { ...party, screen: null });
    expect(
      (await store.pulse("BCDFGH", new Date(0)))?.screenHeardAt,
    ).toBeNull();
  });

  it("finds a waiting code without using it up", async () => {
    const now = new Date();
    const later = new Date(now.getTime() + 600_000);
    await store.createPairing({
      code: "444444",
      screenId: "tv-6",
      expiresAt: later,
      room: null,
    });
    expect(await store.waitingPairing("444444", now)).toBe("tv-6");
    expect(await store.waitingPairing("444444", later)).toBeNull();
    expect(await store.waitingPairing("555555", now)).toBeNull();
    expect(await store.linkPairing("444444", "BCDFGH", now, later)).toBe(
      "tv-6",
    );
    expect(await store.waitingPairing("444444", now)).toBeNull();
  });
});
