import { beforeEach, expect, it } from "vitest";
import { testTrack } from "@/core/testing";
import { DrizzleUsageStore } from "./drizzle-usage-store";
import { describeWithPostgres } from "./postgres-testing";

describeWithPostgres("DrizzleUsageStore", (database) => {
  const [now, end, next] = [1_000, 2_000, 3_000].map((ms) => new Date(ms));
  let usage: DrizzleUsageStore;
  beforeEach(() => {
    usage = new DrizzleUsageStore(database());
  });

  it("counts each key up to its limit", async () => {
    for (const expected of [true, true, false, false])
      expect(await usage.take("k", 2, now, end)).toBe(expected);
    expect(await usage.take("other", 2, now, end)).toBe(true);
  });

  it("allows exactly the limit when many ask at once", async () => {
    const burst = await Promise.all(
      Array.from({ length: 20 }, () => usage.take("k", 5, now, end)),
    );
    expect(burst.filter(Boolean)).toHaveLength(5);
  });

  it("starts over once the count has expired", async () => {
    expect(await usage.take("k", 1, now, end)).toBe(true);
    expect(await usage.take("k", 1, now, end)).toBe(false);
    expect(await usage.take("k", 1, end, next)).toBe(true);
    expect(await usage.take("k", 1, end, next)).toBe(false);
  });

  it("tells when a count is used up, without counting", async () => {
    expect(await usage.usedUp("k", 1, now)).toBe(false);
    await usage.take("k", 2, now, end);
    expect(await usage.usedUp("k", 2, now)).toBe(false);
    expect(await usage.usedUp("k", 1, now)).toBe(true);
    expect(await usage.usedUp("k", 1, end)).toBe(false);
    expect(await usage.take("k", 2, now, end)).toBe(true);
  });

  it("gives back one use, never more than were counted", async () => {
    await usage.giveBack("nothing counted");
    await usage.take("k", 2, now, end);
    for (let i = 0; i < 3; i++) await usage.giveBack("k");
    for (const expected of [true, true, false])
      expect(await usage.take("k", 2, now, end)).toBe(expected);
  });

  it("saves searches until they expire", async () => {
    await usage.saveSearch("abba", [], end);
    await usage.saveSearch("abba", [testTrack("a")], end);
    expect(await usage.savedSearch("abba", now)).toEqual([testTrack("a")]);
    expect(await usage.savedSearch("abba", end)).toBeNull();
    expect(await usage.savedSearch("queen", now)).toBeNull();
  });

  it("deletes what has expired, and only that", async () => {
    await usage.take("old", 1, now, end);
    await usage.take("new", 1, now, next);
    await usage.saveSearch("old", [], end);
    await usage.saveSearch("new", [], next);
    await usage.deleteExpired(end);
    expect(await usage.savedSearch("old", now)).toBeNull();
    expect(await usage.savedSearch("new", now)).toEqual([]);
    expect(await usage.take("old", 1, now, end)).toBe(true);
    expect(await usage.take("new", 1, now, next)).toBe(false);
  });
});
