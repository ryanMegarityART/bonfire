import { describe, expect, it } from "vitest";
import { newParty } from "@/core";
import { createCleanupHandler, ROOM_IDLE_LIMIT_MS } from "./cleanup";
import { MemoryStore } from "./store";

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
    const handler = createCleanupHandler({
      secret: () => "s",
      store: () => store,
      now: () => clock,
    });
    expect((await call(handler, "Bearer wrong")).status).toBe(401);
    expect(await (await call(handler, "Bearer s")).json()).toEqual({
      deleted: 1,
    });
    expect(await store.get("HJKMNP")).not.toBeNull();
  });

  it("refuses to run without a configured secret", async () => {
    const handler = createCleanupHandler({
      secret: () => undefined,
      store: () => new MemoryStore(),
    });
    expect((await call(handler, "Bearer ")).status).toBe(500);
  });
});
