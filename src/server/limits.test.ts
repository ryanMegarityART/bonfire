import { beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_MEMBERS, ProviderRegistry, seededRng } from "@/core";
import { createHttpApi, type HttpApi } from "./http";
import { DrizzleStore } from "./drizzle-store";
import { DrizzleUsageStore } from "./drizzle-usage-store";
import {
  CREATE_LIMITS,
  createAbuseLimits,
  JOIN_LIMITS,
  LINK_LIMITS,
  MISS_LIMIT,
  PAIR_LIMIT,
} from "./limits";
import { describeWithPostgres } from "./postgres-testing";
import {
  createRoomService,
  KEPT_PER_CREATOR,
  UNUSED_LIMIT_MS,
} from "./service";
import { MemoryUsageStore } from "./usage-store";

const HOME = "192.0.2.1";
const CARRIER = "198.51.100.1";

/** The limits as people meet them: through the API, on the stores production uses. */
describeWithPostgres("abuse limits", (database) => {
  let clock: number;
  let ids: number;
  let rng: ReturnType<typeof seededRng>;
  let api: HttpApi;

  /** One server; servers share the database, and nothing else. */
  function server(maxRooms?: number) {
    return createHttpApi(
      createRoomService({
        store: new DrizzleStore(database()),
        providers: new ProviderRegistry(),
        search: null,
        rng,
        now: () => clock,
        newId: () => `id-${++ids}`,
        sleep: async () => {},
        maxRooms,
      }),
      {
        secret: "test-secret",
        usage: new DrizzleUsageStore(database()),
        secureCookies: true,
        now: () => clock,
      },
    );
  }

  beforeEach(() => {
    clock = Date.now();
    ids = 0;
    rng = seededRng(5);
    api = server();
  });

  /** One browser at `address`, keeping the cookie of its party. */
  class Browser {
    cookie = "";
    code = "";
    constructor(private readonly address: string) {}

    private request = (body?: unknown) =>
      new Request("https://bonfire.test/api", {
        method: body === undefined ? "GET" : "POST",
        body: body === undefined ? undefined : JSON.stringify(body),
        headers: { cookie: this.cookie, "x-real-ip": this.address },
      });
    private async read(response: Response) {
      const set = response.headers.get("set-cookie");
      if (set) this.cookie = set.split(";")[0];
      return { status: response.status, body: await response.json() };
    }
    async create() {
      const result = await this.read(await api.create(this.request({})));
      if (result.status === 200) this.code = result.body.code;
      return result;
    }
    join = async (code: string, name = "") => {
      this.code = code;
      return this.read(await api.join(this.request({ name }), code));
    };
    view = async (code = this.code) =>
      this.read(await api.view(this.request(), code));
    command = async (command: unknown) =>
      this.read(await api.command(this.request(command), this.code));
    pair = async () => this.read(await api.pair(this.request({})));
    link = async (code: string) =>
      this.read(await api.link(this.request({ code }), this.code));
  }

  async function hostAt(address: string) {
    const host = new Browser(address);
    expect((await host.create()).status).toBe(200);
    return host;
  }

  /** The code a new TV at `address` shows. */
  const tvCode = async (address: string): Promise<string> =>
    (await new Browser(address).pair()).body.code;

  /** Types codes no TV shows until the host is refused; returns how many were looked up. */
  async function mistype(host: Browser): Promise<number> {
    for (let tries = 0; ; tries++) {
      const { status, body } = await host.link("000000");
      if (status === 429) return tries;
      expect(body.error.code).toBe("no-screen");
    }
  }

  describe("wrong TV codes", () => {
    it("are limited by party, across servers, and right ones are free", async () => {
      const host = await hostAt(HOME);
      for (let i = 0; i < LINK_LIMITS.party.limit + 2; i++)
        expect((await host.link(await tvCode(HOME))).status).toBe(200);
      for (let i = 0; i < LINK_LIMITS.party.limit; i++) {
        api = server();
        expect((await host.link("000000")).status).toBe(404);
      }
      api = server();
      const refused = await host.link(await tvCode(HOME));
      expect(refused.status).toBe(429);
      expect(refused.body.error.message).toMatch(/start a new party/);
    });

    it("leave a genuine host their own tries when others used up the network's", async () => {
      const { party, address, reserved } = LINK_LIMITS;
      const waiting = await hostAt(CARRIER);
      const used: number[] = [];
      for (let i = 0; i < address.limit / party.limit + 2; i++)
        used.push(await mistype(await hostAt(CARRIER)));
      expect(used.slice(0, 2)).toEqual([party.limit, party.limit]);
      expect(used.slice(2)).toEqual([reserved, reserved]);

      const late = await hostAt(CARRIER);
      for (const host of [waiting, late]) {
        expect((await host.link("000000")).status).toBe(404);
        expect((await host.link(await tvCode(HOME))).status).toBe(200);
      }
      // Elsewhere nothing has changed.
      expect(await mistype(await hostAt(HOME))).toBe(party.limit);
    });

    it("say a day when it is the party's own tries that are gone, whatever others did", async () => {
      const host = await hostAt(CARRIER);
      expect(await mistype(host)).toBe(LINK_LIMITS.party.limit);
      for (let i = 0; i < 2; i++) await mistype(await hostAt(CARRIER));
      expect((await host.link("000000")).body.error.message).toMatch(
        /again tomorrow/,
      );
    });

    it("come back after an hour for a party refused because of others", async () => {
      for (let i = 0; i < 2; i++) await mistype(await hostAt(CARRIER));
      const host = await hostAt(CARRIER);
      await mistype(host);
      expect((await host.link("000000")).body.error.message).toMatch(
        /again in an hour/,
      );
      clock += LINK_LIMITS.address.windowMs;
      expect((await host.link(await tvCode(HOME))).status).toBe(200);
    });
  });

  describe("places for parties", () => {
    it("always has one for a new host, however many one address holds", async () => {
      api = server(8);
      const mine = await hostAt(HOME);
      await new Browser(HOME).join(mine.code, "Ada");
      const crowd: Browser[] = [];
      for (let i = 0; i < 12; i++) {
        const host = await hostAt(CARRIER);
        await new Browser(CARRIER).join(host.code);
        crowd.push(host);
      }
      for (let i = 0; i < 3; i++) await hostAt(`203.0.113.${i}`);
      expect((await mine.view()).status).toBe(200);
      const kept = await Promise.all(
        crowd.map(async (h) => (await h.view()).status === 200),
      );
      expect(kept.slice(-KEPT_PER_CREATOR)).not.toContain(false);
      expect(kept.slice(0, 5)).not.toContain(true);
    });

    it("says so when every address holds only a few", async () => {
      api = server(3);
      for (let i = 0; i < 3; i++) {
        const host = await hostAt(`203.0.113.${i}`);
        await new Browser(HOME).join(host.code);
      }
      const { status, body } = await new Browser(HOME).create();
      expect(status).toBe(503);
      expect(body.error.code).toBe("too-many-rooms");
    });

    it("keeps a party people are in before those nobody has open", async () => {
      api = server(6);
      const used: Browser[] = [];
      for (let i = 0; i < 6; i++) {
        const host = await hostAt(CARRIER);
        await new Browser(CARRIER).join(host.code);
        used.push(host);
        clock += 1_000;
      }
      clock += UNUSED_LIMIT_MS;
      // The stalest of them all, but its host is there.
      const [live, ...left] = used;
      await live.view();
      await hostAt(HOME);
      expect((await live.view()).status).toBe(200);
      const gone = await left[0].view();
      expect(gone.status).toBe(404);
      expect(gone.body.error.message).toMatch(/made room for a new one/);
    });

    it("does not count a party that could not be started", async () => {
      const { hour, day } = CREATE_LIMITS;
      const usage = new DrizzleUsageStore(database());
      const giveBack = vi.spyOn(DrizzleUsageStore.prototype, "giveBack");
      api = server(0);
      for (let i = 0; i < hour.limit + 1; i++)
        expect((await new Browser(HOME).create()).status).toBe(503);
      expect(giveBack).toHaveBeenCalledTimes(2 * (hour.limit + 1));
      giveBack.mockRestore();

      const limits = createAbuseLimits({ usage, now: () => clock });
      for (let i = 0; i < day.limit; i++) {
        if (i % hour.limit === 0) clock += hour.windowMs;
        await limits.create("someone");
      }
      clock += hour.windowMs;
      // Refused by the day every time: the hour's uses never run out.
      for (let i = 0; i < hour.limit + 1; i++)
        await expect(limits.create("someone")).rejects.toThrow(
          /again tomorrow/,
        );
    });

    it("limits the parties an address starts, by the hour and the day", async () => {
      const { hour, day } = CREATE_LIMITS;
      for (let i = 0; i < day.limit; i++) {
        if (i > 0 && i % hour.limit === 0) {
          const { status, body } = await new Browser(CARRIER).create();
          expect(status).toBe(429);
          expect(body.error.message).toMatch(/again in an hour/);
          clock += hour.windowMs;
        }
        await hostAt(CARRIER);
      }
      clock += hour.windowMs;
      expect((await new Browser(CARRIER).create()).body.error.message).toMatch(
        /again tomorrow/,
      );
      await hostAt(HOME);
    });
  });

  describe("guest seats", () => {
    it("lets 60 guests in from one Wi-Fi within two minutes, and each back to their own seat", async () => {
      const host = await hostAt(HOME);
      const started = clock;
      const guests: Browser[] = [];
      for (let i = 0; i < 60; i++) {
        const guest = new Browser(HOME);
        expect((await guest.join(host.code, `Guest no ${i}`)).status).toBe(200);
        guests.push(guest);
        clock += 2_000;
      }
      expect(clock - started).toBeLessThanOrEqual(2 * 60_000);
      // Everyone reloads, more than once: no new seats, and nothing counted.
      for (let round = 0; round < 2; round++)
        for (const [i, guest] of guests.entries())
          expect((await guest.join(host.code)).body.you.name).toBe(
            `Guest no ${i}`,
          );
      expect((await host.view()).body.guests).toBe(60);
      expect((await new Browser(HOME).join(host.code)).status).toBe(200);
    });

    it("slows one address down after that, and lets the others in", async () => {
      const host = await hostAt(HOME);
      const { arrival, later } = JOIN_LIMITS;
      for (let i = 0; i < arrival.limit + later.limit; i++) {
        if (i % 20 === 0) api = server();
        expect((await new Browser(CARRIER).join(host.code)).status).toBe(200);
      }
      const late = new Browser(CARRIER);
      const refused = await late.join(host.code);
      expect(refused.status).toBe(429);
      expect(refused.body.error.message).toMatch(/Wi-Fi and mobile data/);
      expect((await host.view()).body.guests).toBeLessThan(MAX_MEMBERS - 1);
      expect((await new Browser(HOME).join(host.code)).status).toBe(200);
      // Another party is counted apart, and here they come in a few at a time.
      const other = await hostAt(CARRIER);
      expect((await new Browser(CARRIER).join(other.code)).status).toBe(200);
      clock += later.windowMs;
      expect((await late.join(host.code)).status).toBe(200);
    });

    it("counts nobody who did not get in", async () => {
      const host = await hostAt(HOME);
      const { arrival, later } = JOIN_LIMITS;
      for (let i = 0; i < arrival.limit + later.limit + 1; i++)
        expect((await new Browser(HOME).join(host.code, "Host")).status).toBe(
          400,
        );
      expect((await new Browser(HOME).join(host.code)).status).toBe(200);
    });

    it("keeps a removed seat out, while joining afresh stays open", async () => {
      const host = await hostAt(HOME);
      const guest = new Browser(HOME);
      await guest.join(host.code, "Ada");
      const [ada] = (await host.view()).body.guestList;
      await host.command({ type: "remove-guest", memberId: ada.id });
      const again = await guest.join(host.code, "Ada");
      expect(again.status).toBe(403);
      expect(again.body.error.code).toBe("removed");
      expect((await new Browser(HOME).join(host.code)).status).toBe(200);
    });
  });

  describe("codes", () => {
    it("with no party are limited by address, across servers", async () => {
      const host = await hostAt(HOME);
      const guest = new Browser(CARRIER);
      await guest.join(host.code);
      const guesser = new Browser(CARRIER);
      for (let i = 0; i < MISS_LIMIT.limit; i++) {
        if (i % 20 === 0) api = server();
        expect((await guesser.view("ZZZZZZ")).status).toBe(404);
      }
      api = server();
      expect((await guesser.view(host.code)).status).toBe(429);
      // People already in, and everyone elsewhere, notice nothing; nor does a new host.
      expect((await guest.view()).status).toBe(200);
      expect((await new Browser(HOME).view(host.code)).status).toBe(200);
      await hostAt(CARRIER);
      clock += MISS_LIMIT.windowMs;
      expect((await guesser.view(host.code)).status).toBe(200);
    });

    it("for TVs are limited by address", async () => {
      for (let i = 0; i < PAIR_LIMIT.limit; i++) await tvCode(CARRIER);
      api = server();
      expect((await new Browser(CARRIER).pair()).status).toBe(429);
      expect((await new Browser(HOME).pair()).status).toBe(200);
    });
  });
});

describe("the count of wrong TV codes for everyone", () => {
  it("leaves each party its own tries once used up, from any address", async () => {
    const limits = createAbuseLimits({
      usage: new MemoryUsageStore(),
      now: () => 0,
    });
    const { everyone, party, reserved } = LINK_LIMITS;
    for (let i = 0; i < everyone.limit; i++)
      await limits.link(`P${Math.floor(i / party.limit)}`, `address ${i}`);
    for (let i = 0; i < reserved; i++) await limits.link("NEW", "elsewhere");
    await expect(limits.link("NEW", "elsewhere")).rejects.toMatchObject({
      status: 429,
    });
  });

  it("does not fail a request when a use cannot be given back", async () => {
    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    const usage = new MemoryUsageStore();
    const limits = createAbuseLimits({ usage, now: () => 0 });
    const refund = await limits.join("ABCDEF", "home");
    vi.spyOn(usage, "giveBack").mockRejectedValueOnce(new Error("down"));
    await expect(refund()).resolves.toBeUndefined();
  });
});
