import { beforeEach, describe, expect, it } from "vitest";
import {
  ProviderRegistry,
  seededRng,
  type LookupResult,
  type SearchProvider,
} from "@/core";
import { testTrack } from "@/core/testing";
import { parseYouTubeLink } from "@/core/youtube-link";
import { ROOM_IDLE_LIMIT_MS } from "./cleanup";
import {
  ADDRESS_LIMITS,
  createHttpApi,
  MEMBER_LIMITS,
  type HttpApi,
} from "./http";
import {
  createRoomService,
  EVICTABLE_AFTER_MS,
  type RoomView,
} from "./service";
import { MemoryStore } from "./store";

let clock: number;
let store: MemoryStore;
let lookups: string[];
let answer: LookupResult | null;
let api: HttpApi;

function build(options: { search?: SearchProvider; maxRooms?: number } = {}) {
  let ids = 0;
  const service = createRoomService({
    store,
    providers: new ProviderRegistry().register({
      id: "youtube",
      parseLink: parseYouTubeLink,
      lookup: async (id) => {
        lookups.push(id);
        return answer ?? { ok: true, track: { ...testTrack(id), id } };
      },
    }),
    search: options.search ?? null,
    rng: seededRng(7),
    now: () => clock,
    newId: () => `id-${++ids}`,
    sleep: async () => {},
    maxRooms: options.maxRooms,
  });
  return createHttpApi(service, {
    secret: "test-secret",
    secureCookies: true,
    now: () => clock,
    addresslessUnlimited: true,
  });
}

beforeEach(() => {
  clock = 1_000_000_000_000;
  store = new MemoryStore(() => clock);
  lookups = [];
  answer = null;
  api = build();
});

/** One browser, keeping its cookies. */
class Browser {
  cookie = "";
  constructor(
    public code = "",
    private readonly address = "",
  ) {}

  private request(body?: unknown, query = "") {
    return new Request(`https://bonfire.test/api${query}`, {
      method: body === undefined ? "GET" : "POST",
      body: body === undefined ? undefined : JSON.stringify(body),
      headers: {
        cookie: this.cookie,
        ...(this.address ? { "x-real-ip": this.address } : {}),
      },
    });
  }
  private async read(response: Response) {
    const set = response.headers.get("set-cookie");
    if (set) this.cookie = set.split(";")[0];
    const body = response.status === 204 ? null : await response.json();
    return { status: response.status, body, set };
  }
  async create() {
    const result = await this.read(await api.create(this.request({})));
    this.code = result.body.code;
    return result;
  }
  join = async (name?: string) =>
    this.read(await api.join(this.request({ name }), this.code));
  view = async (query = "") =>
    this.read(await api.view(this.request(undefined, query), this.code));
  add = async (id: string) =>
    this.read(
      await api.add(
        this.request({ link: `https://youtu.be/${id.padEnd(11, "_")}` }),
        this.code,
      ),
    );
  command = async (command: unknown) =>
    this.read(await api.command(this.request(command), this.code));
  search = async (q: string) =>
    this.read(await api.search(this.request(undefined, `?q=${q}`), this.code));
}

async function party() {
  const host = new Browser();
  await host.create();
  const guest = new Browser(host.code);
  await guest.join("Ada");
  return { host, guest };
}

describe("seats", () => {
  it("gives the host an HttpOnly, Secure, same-site cookie", async () => {
    const { set, body } = await new Browser().create();
    expect(set).toMatch(/HttpOnly/);
    expect(set).toMatch(/Secure/);
    expect(set).toMatch(/SameSite=Lax/);
    expect(body).toMatchObject({ isHost: true, version: 0 });
  });

  it("lets a guest join without a name, and keeps their place on rejoining", async () => {
    const { host } = await party();
    const guest = new Browser(host.code);
    expect((await guest.join()).body.you.name).toBe("Guest 2");
    expect((await guest.join("Someone else")).body).toMatchObject({
      you: { name: "Guest 2" },
      guests: 2,
    });
  });

  it("does not take a forged or borrowed cookie", async () => {
    const { host, guest } = await party();
    const other = new Browser();
    await other.create();
    const thief = new Browser(guest.code);
    const value = other.cookie.split("=")[1];
    for (const cookie of [
      `bonfire_seat_${host.code}=${value}`,
      `bonfire_seat_${host.code}=${host.code}.id-1.${clock + 9e9}.forged`,
    ]) {
      thief.cookie = cookie;
      expect((await thief.view()).body.isHost).toBe(false);
      expect((await thief.command({ type: "start" })).status).toBe(403);
    }
  });
});

describe("host-only commands", () => {
  it("answers 403 to guests and to people who have not joined", async () => {
    const { host, guest } = await party();
    const { body } = await guest.add("a");
    await host.command({ type: "start" });
    for (const browser of [guest, new Browser(host.code)])
      for (const command of [
        { type: "start" },
        { type: "pause", paused: true },
        { type: "advance", itemId: body.queue[0].id, reason: "skipped" },
        { type: "remove", itemId: body.queue[0].id },
      ])
        expect((await browser.command(command)).status).toBe(403);
    expect((await host.view()).body.current.id).toBe(body.queue[0].id);
  });
});

describe("advancing", () => {
  it("moves one song on when two host tabs and a retry report the same end", async () => {
    const { host, guest } = await party();
    for (const id of ["a", "b", "c"]) await guest.add(id);
    const { body } = await host.command({ type: "start" });
    const ended = {
      type: "advance",
      itemId: body.current.id,
      reason: "ended",
    };
    const secondTab = new Browser(host.code);
    secondTab.cookie = host.cookie;
    await Promise.all([
      host.command(ended),
      secondTab.command(ended),
      host.command(ended),
    ]);
    const { body: after } = await host.command(ended);
    expect(after.current.track.title).toBe("Song b__________");
    expect(after.queue).toHaveLength(1);
  });

  it("keeps every vote when many arrive at once", async () => {
    const { host, guest } = await party();
    const { body } = await guest.add("a");
    const voters = await Promise.all(
      Array.from({ length: 8 }, async () => {
        const voter = new Browser(host.code);
        await voter.join();
        return voter;
      }),
    );
    const results = await Promise.all(
      voters.map((v) =>
        v.command({ type: "vote", itemId: body.queue[0].id, vote: 1 }),
      ),
    );
    expect(results.map((r) => r.status)).toEqual(Array(8).fill(200));
    expect((await host.view()).body.queue[0].score).toBe(8);
  });
});

describe("adding songs", () => {
  it("adds the song behind a link", async () => {
    const { guest } = await party();
    const { status, body } = await guest.add("a");
    expect(status).toBe(200);
    expect(body.queue[0]).toMatchObject({ addedBy: "Ada", yours: true });
  });

  it("asks YouTube only for members with room for a new song", async () => {
    const { host, guest } = await party();
    expect((await new Browser(host.code).add("a")).status).toBe(403);
    expect(lookups).toEqual([]);
    await guest.add("a");
    expect((await host.add("a")).body.error.code).toBe("duplicate");
    for (const id of ["b", "c", "d", "e"]) await guest.add(id);
    expect((await guest.add("f")).body.error.code).toBe("too-many-songs");
    expect(lookups).toHaveLength(5);
  });

  it("queues a song once when two people add it at the same moment", async () => {
    const { host, guest } = await party();
    const results = await Promise.all([host.add("a"), guest.add("a")]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await host.view()).body.queue).toHaveLength(1);
  });

  it("explains links and videos it cannot use", async () => {
    const { guest } = await party();
    const bad = await api.add(
      new Request("https://x/api", {
        method: "POST",
        body: JSON.stringify({ link: "https://vimeo.com/1" }),
        headers: { cookie: guest.cookie },
      }),
      guest.code,
    );
    expect(bad.status).toBe(400);
    expect((await bad.json()).error.message).toMatch(/Copy link/);
    answer = { ok: false, reason: "not-playable" };
    expect((await guest.add("a")).body.error.message).toMatch(
      /outside YouTube/,
    );
    answer = { ok: false, reason: "unavailable" };
    expect((await guest.add("a")).status).toBe(502);
  });

  it("slows down someone adding without pause", async () => {
    const { host } = await party();
    const { limit, windowMs } = MEMBER_LIMITS.add;
    for (let i = 0; i < limit; i++)
      expect((await host.add(`s${i}`)).status).toBe(200);
    expect((await host.add("more")).status).toBe(429);
    clock += windowMs + 1;
    expect((await host.add("more")).status).toBe(200);
  });
});

describe("polling", () => {
  it("answers 204 until something changes", async () => {
    const { host, guest } = await party();
    const { version } = (await host.view()).body as RoomView;
    expect((await host.view(`?since=${version}`)).status).toBe(204);
    await guest.add("a");
    expect((await host.view(`?since=${version}`)).body.version).toBe(
      version + 1,
    );
    expect((await host.view("?since=junk")).status).toBe(200);
  });
});

describe("search", () => {
  it("is off without a search provider, and the view says so", async () => {
    const { guest } = await party();
    expect((await guest.view()).body.canSearch).toBe(false);
    expect((await guest.search("abba")).body.error.code).toBe("no-search");
  });

  it("answers members only", async () => {
    api = build({ search: { search: async () => [testTrack("a")] } });
    const { host, guest } = await party();
    expect((await guest.view()).body.canSearch).toBe(true);
    expect((await guest.search("abba")).body.tracks).toHaveLength(1);
    expect((await guest.search("a")).status).toBe(400);
    expect((await new Browser(host.code).search("abba")).status).toBe(403);
  });
});

describe("expiry and the cap on parties", () => {
  it("forgets a party nobody has touched for two days", async () => {
    const { host } = await party();
    const { version } = (await host.view()).body;
    clock += ROOM_IDLE_LIMIT_MS + 1;
    expect((await host.view()).status).toBe(404);
    expect((await host.view(`?since=${version}`)).status).toBe(404);
  });

  it("replaces the stalest quiet party at the cap, never a recent one", async () => {
    api = build({ maxRooms: 2 });
    const [first, second] = [new Browser(), new Browser()];
    await first.create();
    clock += 1000;
    await second.create();
    const refused = await api.create(
      new Request("https://x/api", { method: "POST" }),
    );
    expect(refused.status).toBe(503);
    clock += EVICTABLE_AFTER_MS;
    await new Browser().create();
    expect((await first.view()).status).toBe(404);
    expect((await second.view()).status).toBe(200);
  });
});

describe("guessing codes", () => {
  it("is cut off per address, without shutting out people already in", async () => {
    const { host } = await party();
    const guest = new Browser(host.code, "1.1.1.1");
    await guest.join("Ada");
    const guesser = new Browser("BCDFGH", "1.1.1.1");
    const { limit, windowMs } = ADDRESS_LIMITS.miss;
    for (let i = 0; i < limit; i++) {
      const guess = i % 2 ? guesser.view() : guesser.join();
      expect((await guess).status).toBe(404);
    }
    guesser.code = host.code;
    expect((await guesser.view()).status).toBe(429);
    expect((await guesser.join()).status).toBe(429);
    expect((await guest.view()).status).toBe(200);
    expect((await new Browser(host.code, "2.2.2.2").view()).status).toBe(200);
    clock += windowMs + 1;
    expect((await guesser.view()).status).toBe(200);
  });
});

describe("bad requests", () => {
  it("are refused with a reason", async () => {
    const { host } = await party();
    const post = (body: string) =>
      api.command(
        new Request("https://x/api", {
          method: "POST",
          body,
          headers: { cookie: host.cookie },
        }),
        host.code,
      );
    expect((await post("{oops")).status).toBe(400);
    expect((await post("[]")).status).toBe(400);
    expect((await post('{"type":"vote","itemId":"x","vote":9}')).status).toBe(
      400,
    );
    expect((await post("x".repeat(9000))).status).toBe(413);
    expect((await new Browser("not a code").view()).status).toBe(404);
    expect((await new Browser("BCDFGH").view()).status).toBe(404);
  });
});
