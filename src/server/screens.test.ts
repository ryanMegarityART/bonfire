import { beforeEach, describe, expect, it } from "vitest";
import { ProviderRegistry, seededRng } from "@/core";
import { testTrack } from "@/core/testing";
import { parseYouTubeLink } from "@/core/youtube-link";
import { createCleanupHandler } from "./cleanup";
import { createHttpApi, SCREEN_LOST_HEADER, type HttpApi } from "./http";
import { LINK_LIMITS, MISS_LIMIT } from "./limits";
import { createRoomService, PAIRING_TTL_MS, SCREEN_LOST_MS } from "./service";
import { MemoryStore } from "./store";
import { MemoryUsageStore } from "./usage-store";

let clock: number;
let store: MemoryStore;
let api: HttpApi;
let ids: number;

beforeEach(() => {
  clock = 1_000_000_000_000;
  store = new MemoryStore(() => clock);
  ids = 0;
  api = createHttpApi(
    createRoomService({
      store,
      providers: new ProviderRegistry().register({
        id: "youtube",
        parseLink: parseYouTubeLink,
        lookup: async (id) => ({ ok: true, track: { ...testTrack(id), id } }),
      }),
      search: null,
      rng: seededRng(11),
      now: () => clock,
      newId: () => `id-${++ids}`,
      sleep: async () => {},
    }),
    {
      secret: "test-secret",
      usage: new MemoryUsageStore(),
      secureCookies: true,
      now: () => clock,
      addresslessUnlimited: true,
    },
  );
});

/** One browser with its own cookie jar: a TV can hold a pairing cookie and a player cookie at once. */
class Browser {
  private readonly jar = new Map<string, string>();
  code = "";
  constructor(private readonly address = "") {}

  private request(body?: unknown, query = "") {
    return new Request(`https://bonfire.test/api${query}`, {
      method: body === undefined ? "GET" : "POST",
      body: body === undefined ? undefined : JSON.stringify(body),
      headers: {
        cookie: [...this.jar].map(([k, v]) => `${k}=${v}`).join("; "),
        ...(this.address ? { "x-real-ip": this.address } : {}),
      },
    });
  }
  private async read(response: Response) {
    const set = response.headers.get("set-cookie");
    if (set) {
      const [pair] = set.split(";");
      const at = pair.indexOf("=");
      this.jar.set(pair.slice(0, at), pair.slice(at + 1));
    }
    const body = response.status === 204 ? null : await response.json();
    return {
      status: response.status,
      body,
      set,
      lost: response.headers.get(SCREEN_LOST_HEADER),
    };
  }
  cookieNames = () => [...this.jar.keys()];
  async create() {
    const result = await this.read(await api.create(this.request({})));
    this.code = result.body.code;
    return result;
  }
  join = async (code: string, name = "") => {
    this.code = code;
    return this.read(await api.join(this.request({ name }), code));
  };
  view = async (code = this.code) =>
    this.read(await api.view(this.request(), code));
  poll = async (since: number, code = this.code) =>
    this.read(await api.view(this.request(undefined, `?since=${since}`), code));
  command = async (command: unknown) =>
    this.read(await api.command(this.request(command), this.code));
  add = async (id: string) =>
    this.read(
      await api.add(
        this.request({ link: `https://youtu.be/${id.padEnd(11, "_")}` }),
        this.code,
      ),
    );
  player = async (command: unknown, code = this.code) =>
    this.read(await api.player(this.request(command), code));
  pair = async () => this.read(await api.pair(this.request({})));
  pairing = async () => this.read(await api.pairing(this.request()));
  link = async (screenCode: string) =>
    this.read(await api.link(this.request({ code: screenCode }), this.code));
}

/** A started party with a song playing, one waiting, and a TV showing a code. */
async function setUp() {
  const host = new Browser();
  await host.create();
  const guest = new Browser();
  await guest.join(host.code, "Ada");
  await guest.add("one");
  await guest.add("two");
  await host.command({ type: "start" });
  const tv = new Browser();
  const { body } = await tv.pair();
  return { host, guest, tv, screenCode: body.code as string };
}

/** The TV collects its seat once linked, as its page does while it waits. */
async function collect(tv: Browser) {
  const { body } = await tv.pairing();
  expect(body).toMatchObject({ state: "linked" });
  tv.code = body.room;
}

describe("linking a TV", () => {
  it("shows a fresh six-digit code that waits until the host types it", async () => {
    const tv = new Browser();
    const { body, set } = await tv.pair();
    expect(body.code).toMatch(/^\d{6}$/);
    expect(body.expiresAt).toBe(clock + PAIRING_TTL_MS);
    expect(set).toMatch(/HttpOnly/);
    expect((await tv.pairing()).body).toEqual(body);
    expect((await new Browser().pairing()).status).toBe(404);
  });

  it("moves the music to the TV, which plays but is no member", async () => {
    const { host, tv, screenCode } = await setUp();
    const linked = await host.link(screenCode.replace(/^(\d{3})/, "$1 "));
    expect(linked.status).toBe(200);
    expect(linked.body).toMatchObject({
      isHost: true,
      isPlayer: false,
      onScreen: true,
    });
    await collect(tv);
    expect(tv.cookieNames()).toContain(`bonfire_player_${host.code}`);
    expect(tv.cookieNames()).not.toContain(`bonfire_seat_${host.code}`);
    const view = (await tv.view()).body;
    expect(view).toMatchObject({
      isPlayer: true,
      isHost: false,
      you: null,
      guestList: null,
      current: { track: { title: expect.stringMatching(/^Song one/) } },
    });

    // It reports what its player does, and nothing else.
    expect((await tv.player({ type: "pause", paused: true })).status).toBe(204);
    expect((await host.view()).body.paused).toBe(true);
    expect(
      (
        await tv.player({
          type: "advance",
          itemId: view.current.id,
          reason: "ended",
        })
      ).status,
    ).toBe(204);
    expect((await host.view()).body.current.track.title).toMatch(/^Song two/);
    for (const command of [
      { type: "start" },
      { type: "vote", itemId: "x", vote: 1 },
    ])
      expect((await tv.command(command)).status).toBe(403);
    expect((await tv.add("three")).status).toBe(403);
  });

  it("works once only, and not after ten minutes", async () => {
    const { host, screenCode } = await setUp();
    expect((await host.link(screenCode)).status).toBe(200);
    expect((await host.link(screenCode)).body.error.code).toBe("no-screen");

    const late = new Browser();
    const { body } = await late.pair();
    clock += PAIRING_TTL_MS + 1;
    expect((await host.link(body.code)).status).toBe(404);
    expect((await late.pairing()).status).toBe(404);
  });

  it("needs the host's seat: a guest who scans the TV cannot take the party over", async () => {
    const { host, guest, tv, screenCode } = await setUp();
    const stranger = new Browser();
    stranger.code = host.code;
    for (const browser of [guest, stranger])
      expect((await browser.link(screenCode)).status).toBe(403);
    expect((await tv.pairing()).body.state).toBe("waiting");
    // The code is not used up by their tries.
    expect((await host.link(screenCode)).status).toBe(200);
  });

  it("cannot be used to steal another party, and is slow to guess", async () => {
    const { host, screenCode } = await setUp();
    // Another host typing this TV's code takes the TV, never the first party.
    const other = new Browser("203.0.113.9");
    await other.create();
    expect((await other.link(screenCode)).status).toBe(200);
    expect((await host.link(screenCode)).status).toBe(404);
    expect((await host.view()).body).toMatchObject({
      isPlayer: true,
      onScreen: false,
    });
    for (let i = 0; i < LINK_LIMITS.party.limit; i++)
      expect((await other.link("000000")).status).toBe(404);
    expect((await other.link("000000")).status).toBe(429);
    // Another host still can, and so can this one again once the count starts over.
    const next = new Browser();
    expect((await host.link((await next.pair()).body.code)).status).toBe(200);
    clock += LINK_LIMITS.party.windowMs;
    const { body } = await new Browser().pair();
    expect((await other.link(body.code)).status).toBe(200);
  });

  it("does not let a guest use up the host's tries", async () => {
    const { host, guest, screenCode } = await setUp();
    for (let i = 0; i < LINK_LIMITS.party.limit + 5; i++)
      expect((await guest.link("000000")).status).toBe(403);
    expect((await host.link(screenCode)).status).toBe(200);
  });

  it("uses up the code only when the party has moved", async () => {
    const { host, tv, screenCode } = await setUp();
    const save = store.save.bind(store);
    store.save = async () => null;
    try {
      expect((await host.link(screenCode)).status).toBe(503);
    } finally {
      store.save = save;
    }
    expect((await tv.pairing()).body.state).toBe("waiting");
    expect((await host.link(screenCode)).status).toBe(200);
  });

  it("moves the party back when someone else used the code at the same moment", async () => {
    const { host, tv, screenCode } = await setUp();
    const link = store.linkPairing.bind(store);
    store.linkPairing = async (...args) => {
      await link(screenCode, "OTHERS", args[2], args[3]);
      return link(...args);
    };
    expect((await host.link(screenCode)).body.error.code).toBe("no-screen");
    expect((await host.view()).body).toMatchObject({
      isPlayer: true,
      onScreen: false,
    });
    expect((await tv.pairing()).body).toEqual({
      state: "linked",
      room: "OTHERS",
    });
  });

  it("refuses codes that are not six digits", async () => {
    const { host } = await setUp();
    expect((await host.link("12345")).body.error.code).toBe("bad-screen-code");
    expect((await host.link("abcdef")).status).toBe(400);
  });
});

describe("a TV that lets go", () => {
  it("gives the music back to the host when the TV shows a new code", async () => {
    const { host, tv, screenCode } = await setUp();
    await host.link(screenCode);
    await collect(tv);
    expect((await tv.player({ type: "release" })).status).toBe(204);
    expect((await host.view()).body).toMatchObject({
      isPlayer: true,
      onScreen: false,
    });
    expect((await tv.view()).body.isPlayer).toBe(false);
  });

  it("changes nothing when a TV the music has left lets go", async () => {
    const { host, tv, screenCode } = await setUp();
    await host.link(screenCode);
    await collect(tv);
    const second = new Browser();
    await host.link((await second.pair()).body.code);
    await collect(second);
    expect((await tv.player({ type: "release" })).status).toBe(204);
    expect((await second.view()).body.isPlayer).toBe(true);
    expect(
      (await new Browser().player({ type: "release" }, host.code)).status,
    ).toBe(403);
  });
});

describe("a TV that goes quiet", () => {
  it("tells the host and guests after half a minute without a word, and again when it is back", async () => {
    const { host, guest, tv, screenCode } = await setUp();
    await host.link(screenCode);
    await collect(tv);
    const { version } = (await host.view()).body;
    expect((await host.view()).body.screenLost).toBe(false);
    expect((await host.poll(version)).lost).toBe("0");

    // It keeps asking, so it is there.
    for (let i = 0; i < 4; i++) {
      clock += 10_000;
      await tv.view();
    }
    expect((await guest.poll(version)).lost).toBe("0");

    clock += SCREEN_LOST_MS + 1;
    const polled = await host.poll(version);
    expect(polled.status).toBe(204);
    expect(polled.lost).toBe("1");
    expect((await guest.view()).body.screenLost).toBe(true);
    expect((await host.view()).body.screenLost).toBe(true);

    // Back on the Wi-Fi: its next poll clears it.
    await tv.view();
    expect((await guest.poll(version)).lost).toBe("0");

    // Played back on the phone, there is no TV to lose.
    clock += SCREEN_LOST_MS + 1;
    const back = (await host.command({ type: "play-here" })).body;
    expect(back.screenLost).toBe(false);
    expect((await host.poll(back.version)).lost).toBe("0");
  });

  it("counts a paused TV's polls too", async () => {
    const { host, tv, screenCode } = await setUp();
    await host.link(screenCode);
    await collect(tv);
    await tv.player({ type: "pause", paused: true });
    for (let i = 0; i < 6; i++) {
      clock += 10_000;
      await tv.view();
    }
    expect((await host.view()).body.screenLost).toBe(false);
  });
});

describe("a guesser on the party's Wi-Fi", () => {
  it("cannot shut out the TV", async () => {
    const { host } = await setUp();
    const tv = new Browser("198.51.100.7");
    const pairCode = (await tv.pair()).body.code;
    await host.link(pairCode);
    await collect(tv);
    const guesser = new Browser("198.51.100.7");
    for (let i = 0; i < MISS_LIMIT.limit + 1; i++) await guesser.view("ZZZZZZ");
    expect((await guesser.view("ZZZZZZ")).status).toBe(429);
    expect((await tv.view()).status).toBe(200);
  });
});

describe("one player at a time", () => {
  it("takes the music back to the host, and the TV stops being the player", async () => {
    const { host, tv, screenCode } = await setUp();
    await host.link(screenCode);
    await collect(tv);
    const { body } = await host.command({ type: "play-here" });
    expect(body).toMatchObject({ isPlayer: true, onScreen: false });
    expect((await tv.view()).body.isPlayer).toBe(false);
    const current = body.current.id;
    expect(
      (
        await tv.player({
          type: "advance",
          itemId: current,
          reason: "ended",
        })
      ).status,
    ).toBe(403);
    expect((await host.view()).body.current.id).toBe(current);
  });

  it("moves from one TV to the next", async () => {
    const { host, tv, screenCode } = await setUp();
    await host.link(screenCode);
    await collect(tv);
    const second = new Browser();
    await host.link((await second.pair()).body.code);
    await collect(second);
    expect((await tv.view()).body.isPlayer).toBe(false);
    expect((await second.view()).body.isPlayer).toBe(true);
    expect((await guestOnly(host.code)).isPlayer).toBe(false);
  });

  it("lets only the host set the volume", async () => {
    const { host, guest } = await setUp();
    expect(
      (await host.command({ type: "volume", level: 30 })).body.volume,
    ).toBe(30);
    expect((await guest.command({ type: "volume", level: 90 })).status).toBe(
      403,
    );
    expect((await host.command({ type: "volume", level: 101 })).status).toBe(
      400,
    );
  });
});

async function guestOnly(code: string) {
  const someone = new Browser();
  await someone.join(code, "Late");
  return (await someone.view()).body;
}

describe("carrying on from the same place", () => {
  it("hands the new player where the song had got to, counting the time since", async () => {
    const { host, tv, screenCode } = await setUp();
    const current = (await host.view()).body.current.id;
    expect((await host.view()).body.position).toBeNull();
    expect(
      (await host.player({ type: "position", itemId: current, seconds: 61.7 }))
        .status,
    ).toBe(204);
    const version = (await host.view()).body.version;
    // Saving a position is no change: phones polling with `since` still get 204.
    expect(version).toBe((await host.view()).body.version);

    await host.link(screenCode);
    await collect(tv);
    clock += 5_000;
    expect((await tv.view()).body.position).toEqual({
      itemId: current,
      seconds: 66,
    });
    // Only the player sees it, and only the player may report it.
    expect((await host.view()).body.position).toBeNull();
    expect(
      (await host.player({ type: "position", itemId: current, seconds: 1 }))
        .status,
    ).toBe(403);

    // A pause stops the clock.
    await tv.player({ type: "position", itemId: current, seconds: 80 });
    await tv.player({ type: "pause", paused: true });
    clock += 60_000;
    expect((await tv.view()).body.position.seconds).toBe(80);
  });

  it("does not count paused time as played, after the music resumes", async () => {
    const { host } = await setUp();
    const current = (await host.view()).body.current.id;
    await host.player({ type: "position", itemId: current, seconds: 30 });
    clock += 5_000;
    await host.command({ type: "pause", paused: true });
    clock += 10 * 60_000;
    await host.command({ type: "pause", paused: false });
    clock += 2_000;
    expect((await host.view()).body.position).toEqual({
      itemId: current,
      seconds: 37,
    });
  });

  it("forgets a position that belongs to a song that has gone", async () => {
    const { host } = await setUp();
    const current = (await host.view()).body.current.id;
    await host.player({ type: "position", itemId: current, seconds: 30 });
    await host.command({ type: "advance", itemId: current, reason: "skipped" });
    expect((await host.view()).body.position).toBeNull();
    await host.player({ type: "position", itemId: current, seconds: 50 });
    expect((await host.view()).body.position).toBeNull();
  });
});

describe("cleanup", () => {
  it("deletes expired TV codes", async () => {
    const tv = new Browser();
    await tv.pair();
    clock += PAIRING_TTL_MS + 1;
    const handler = createCleanupHandler({
      secret: () => "s",
      store: () => store,
      usage: () => new MemoryUsageStore(),
      now: () => clock,
    });
    await handler(
      new Request("https://bonfire.test/api/cron/cleanup", {
        headers: { authorization: "Bearer s" },
      }),
    );
    expect(await store.deleteExpiredPairings(new Date(clock))).toBe(0);
    expect((await tv.pairing()).status).toBe(404);
  });
});

describe("a browser that was a TV and is the host", () => {
  it("reports as the host once the music is back with it", async () => {
    const { host } = await setUp();
    // The host's own browser shows /tv in another tab and links it.
    const { body } = await host.pair();
    await host.link(body.code);
    await collect(host);
    const current = (await host.view()).body.current.id;
    await host.command({ type: "play-here" });
    expect(
      (await host.player({ type: "position", itemId: current, seconds: 30 }))
        .status,
    ).toBe(204);
    expect((await host.view()).body.position).toEqual({
      itemId: current,
      seconds: 30,
    });
  });

  it("forgets a position past the end of the song", async () => {
    const { host } = await setUp();
    const current = (await host.view()).body.current.id;
    await host.player({
      type: "position",
      itemId: current,
      seconds: 120,
      duration: 180,
    });
    clock += 30_000;
    expect((await host.view()).body.position.seconds).toBe(150);
    clock += 20 * 60_000;
    expect((await host.view()).body.position).toBeNull();
  });
});
