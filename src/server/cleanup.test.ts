import { describe, expect, it } from "vitest";
import { newParty } from "@/core";
import { createCleanupHandler, ROOM_IDLE_LIMIT_MS } from "./cleanup";
import { MemoryStore } from "./store";
import { MemoryUsageStore } from "./usage-store";

describe("cleanup cron", () => {
  const call = (handler: (r: Request) => Promise<Response>, auth?: string) =>
    handler(
      new Request("http://x/api/cron/cleanup", {
        headers: auth ? { authorization: auth } : {},
      }),
    );

  it("deletes rooms idle for two days, only with the cron secret", async () => {
    let clock = 0;
    const store = new MemoryStore(() => clock);
    await store.create(newParty("BCDFGH", "a"));
    clock = ROOM_IDLE_LIMIT_MS + 1;
    await store.create(newParty("HJKMNP", "b"));
    const usage = new MemoryUsageStore();
    await usage.saveSearch("abba", [], new Date(clock));
    await usage.saveSearch("queen", [], new Date(clock + 1));
    const handler = createCleanupHandler({
      usage: () => usage,
      secret: () => "s",
      store: () => store,
      now: () => clock,
    });
    expect((await call(handler, "Bearer wrong")).status).toBe(401);
    expect(await (await call(handler, "Bearer s")).json()).toEqual({
      deleted: 1,
    });
    expect(await store.get("HJKMNP")).not.toBeNull();
    expect(await usage.savedSearch("abba", new Date(0))).toBeNull();
    expect(await usage.savedSearch("queen", new Date(0))).toEqual([]);
  });

  it("refuses to run without a configured secret", async () => {
    const handler = createCleanupHandler({
      usage: () => new MemoryUsageStore(),
      secret: () => undefined,
      store: () => new MemoryStore(),
    });
    expect((await call(handler, "Bearer ")).status).toBe(500);
  });
});
