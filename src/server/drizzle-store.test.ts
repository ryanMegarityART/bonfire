import { sql } from "drizzle-orm";
import { beforeEach, expect, it } from "vitest";
import { applyCommand, join, newParty, type Party } from "@/core";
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
  /** The codes of all stored parties, in order. */
  async function codes() {
    const rows = await database().execute(
      sql`select code from bonfire.rooms order by code`,
    );
    return rows.map((row) => row.code as string);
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

  it("counts the parties an address started, without those left alone", async () => {
    await store.create(newParty("BCDFGH", "h"), "home");
    await store.create(newParty("HJKMNP", "h"), "home");
    await store.create(newParty("RSTVWX", "h"), "elsewhere");
    await store.create(newParty("XWVTSR", "h"));
    await age("HJKMNP", 1_000_000);
    expect(await store.countStartedBy("home", new Date(0))).toBe(2);
    const since = new Date(Date.now() - 500_000);
    expect(await store.countStartedBy("home", since)).toBe(1);
    expect(await store.countStartedBy("nowhere", since)).toBe(0);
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

  it("makes room with parties not in use: empty ones first, the fullest last", async () => {
    const song = (p: Party, name: string) =>
      applyCommand(
        p,
        "h",
        { type: "add", itemId: name, track: testTrack(name) },
        0,
      );
    const started = (p: Party) => applyCommand(p, "h", { type: "start" }, 0);
    const fresh = (code: string) => newParty(code, "h");
    const HOUR = 3_600_000;
    // By code: the party, and how many hours ago it changed.
    const parties: [Party, number][] = [
      [fresh("EMPTY"), 2],
      [started(fresh("EMPTIER")), 3],
      [fresh("OPEN"), 9],
      [fresh("NEW"), 0],
      [join(fresh("GUEST"), "a", ""), 8],
      [started(song(fresh("PLAYING"), "x")), 9],
      [song(song(fresh("SONGS"), "x"), "y"), 20],
      [song(fresh("RECENT"), "x"), 5],
      [song(fresh("POLLED"), "x"), 20],
      [{ ...song(fresh("SCREEN"), "x"), screen: { id: "tv" } }, 20],
    ];
    for (const [p, hours] of parties) {
      await store.create(p, "shared");
      await age(p.code, hours * HOUR);
    }
    const ago = (hours: number) => new Date(Date.now() - hours * HOUR);
    await store.markSeen("OPEN", ["h"], new Date());
    await store.markSeen("POLLED", ["h"], ago(5));
    await store.markScreenSeen("SCREEN", "tv", ago(5));
    await store.markSeen("SONGS", ["h"], ago(7));

    const since = { idleSince: ago(6), emptyIdleSince: ago(1) };
    const gone: string[] = [];
    for (;;) {
      const before = await codes();
      const deleted = await store.deleteLeastUsed(1, since);
      const after = await codes();
      expect(before.length - after.length).toBe(deleted);
      if (deleted === 0) break;
      gone.push(...before.filter((code) => !after.includes(code)));
    }
    expect(gone).toEqual(["EMPTIER", "EMPTY", "PLAYING", "GUEST", "SONGS"]);
    expect(await codes()).toEqual([
      "NEW",
      "OPEN",
      "POLLED",
      "RECENT",
      "SCREEN",
    ]);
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
