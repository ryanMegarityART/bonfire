import { beforeEach, describe, expect, it, vi } from "vitest";
import { applyCommand, MAX_MEMBERS, ProviderRegistry, seededRng } from "@/core";
import { testTrack } from "@/core/testing";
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
import { createRoomService, IN_USE_MS } from "./service";
import { MemoryUsageStore } from "./usage-store";

const HOME = "192.0.2.1";
const CARRIER = "198.51.100.1";

/** The limits as people meet them: through the API, on the stores production uses. */
describeWithPostgres("abuse limits", (database) => {
  let clock: number;
  let ids: number;
  let rng: ReturnType<typeof seededRng>;
  let api: HttpApi;

  const service = (maxRooms?: number) =>
    createRoomService({
      store: new DrizzleStore(database()),
      providers: new ProviderRegistry(),
      search: null,
      rng,
      now: () => clock,
      newId: () => `id-${++ids}`,
      sleep: async () => {},
      maxRooms,
    });

  /** One server; servers share the database, and nothing else. */
  const server = (maxRooms?: number) =>
    createHttpApi(service(maxRooms), {
      secret: "test-secret",
      usage: new DrizzleUsageStore(database()),
      secureCookies: true,
      now: () => clock,
    });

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
    link = async (code: string, key?: string) =>
      this.read(await api.link(this.request({ code, key }), this.code));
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
      expect(refused.body.error.message).toMatch(
        /Scan the QR code .* tomorrow/,
      );
    });

    it("leave a party its own tries when others used up the network's, a few per address it was started from", async () => {
      const { party, address, reserved } = LINK_LIMITS;
      const used: number[] = [];
      for (let i = 0; i < address.limit / party.limit + 3; i++)
        used.push(await mistype(await hostAt(CARRIER)));
      expect(used).toEqual([
        party.limit,
        party.limit,
        reserved.party,
        reserved.creator.limit - reserved.party,
        0,
      ]);
      // Elsewhere nothing has changed.
      expect(await mistype(await hostAt(HOME))).toBe(party.limit);
      // The network's tries come back after an hour, those kept for its parties after a day.
      clock += address.windowMs;
      expect(await mistype(await hostAt(CARRIER))).toBe(party.limit);
      expect(await mistype(await hostAt(CARRIER))).toBe(party.limit);
      expect(await mistype(await hostAt(CARRIER))).toBe(0);
      clock += reserved.creator.windowMs;
      for (let i = 0; i < 2; i++) await mistype(await hostAt(CARRIER));
      expect(await mistype(await hostAt(CARRIER))).toBe(reserved.party);
    });

    it("never stop a host who scans the TV's QR code", async () => {
      const host = await hostAt(CARRIER);
      expect(await mistype(host)).toBe(LINK_LIMITS.party.limit);
      for (let i = 0; i < 4; i++) await mistype(await hostAt(CARRIER));
      const refused = await host.link(await tvCode(HOME));
      expect(refused.status).toBe(429);
      expect(refused.body.error.message).toMatch(/Scan the QR code on the TV/);

      const tv = (await new Browser(HOME).pair()).body;
      const other = (await new Browser(HOME).pair()).body;
      // Another TV's key, or a made-up one, proves nothing, and says nothing about the code.
      for (const [code, key] of [
        [tv.code, other.key],
        [tv.code, ""],
        ["000000", tv.key],
      ]) {
        const wrong = await host.link(code, key);
        expect(wrong.status).toBe(404);
        expect(wrong.body.error.code).toBe("no-screen");
      }
      expect((await host.link(tv.code, tv.key)).status).toBe(200);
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
    it("never come from a playing party, though 60 others share its address", async () => {
      const store = new DrizzleStore(database());
      const rooms = service(61);
      /** A party with a guest, and a song playing. */
      const play = async () => {
        const { code, memberId } = await rooms.create("shared");
        await rooms.join(code, "", null);
        const { party, version } = (await store.get(code))!;
        const add = {
          type: "add",
          itemId: "i",
          track: testTrack("a"),
        } as const;
        const playing = applyCommand(
          applyCommand(party, memberId, add, clock),
          memberId,
          { type: "start" },
          clock,
        );
        expect(await store.save(version, playing)).not.toBeNull();
        return { code, memberId };
      };
      const mine = await play();
      const others = [];
      for (let i = 0; i < 60; i++) others.push(await play());
      // The stalest of them all, and the others are just as busy: the newcomer is refused.
      await expect(rooms.create("elsewhere")).rejects.toMatchObject({
        status: 503,
        code: "too-many-rooms",
      });
      expect(await store.count()).toBe(61);

      // Later only its own host still has it open: any of the others goes first.
      clock += IN_USE_MS + 60_000;
      await rooms.view(mine.code, mine.memberId);
      for (let i = 0; i < 60; i++) {
        const { code, memberId } = await rooms.create("elsewhere");
        // The database dates it by the real clock, which is behind this one: seen now, it counts as new.
        await rooms.view(code, memberId);
      }
      await expect(rooms.create("elsewhere")).rejects.toMatchObject({
        status: 503,
      });
      expect((await store.get(mine.code))?.party.current).not.toBeNull();
      expect(await store.get(others[0].code)).toBeNull();
    });

    it("says what may have happened to a party that is gone", async () => {
      api = server(1);
      const host = await hostAt(HOME);
      clock += IN_USE_MS + 60_000;
      await hostAt(CARRIER);
      const gone = await host.view();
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
  const { everyone, party, reserved, ceiling } = LINK_LIMITS;
  const build = () =>
    createAbuseLimits({ usage: new MemoryUsageStore(), now: () => 0 });

  it("leaves each party its own tries once used up, from any address", async () => {
    const limits = build();
    for (let i = 0; i < everyone.limit; i++)
      await limits.link(`P${Math.floor(i / party.limit)}`, `a${i}`, `a${i}`);
    for (let i = 0; i < reserved.party; i++)
      await limits.link("NEW", "elsewhere", "elsewhere");
    await expect(
      limits.link("NEW", "elsewhere", "elsewhere"),
    ).rejects.toMatchObject({ status: 429 });
  });

  it("stops at the ceiling, whoever asks, and only counts codes that were wrong", async () => {
    const limits = build();
    const refund = await limits.link("FIRST", "first", "first");
    await refund();
    for (let i = 0; i < ceiling.limit; i++)
      await limits.link(`P${i}`, `a${i}`, `a${i}`);
    await expect(limits.link("NEW", "new", "new")).rejects.toThrow(
      /Scan the QR code on the TV .* in an hour/,
    );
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
