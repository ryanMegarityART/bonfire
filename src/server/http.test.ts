import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  MAX_MEMBERS,
  ProviderRegistry,
  REJOIN_WAIT_MS,
  seededRng,
  type LookupResult,
  type Rng,
} from "@/core";
import { testTrack } from "@/core/testing";
import { parseYouTubeLink } from "@/core/youtube-link";
import { ROOM_IDLE_LIMIT_MS } from "./cleanup";
import { createHttpApi, MEMBER_LIMITS, type HttpApi } from "./http";
import { CREATE_LIMITS, JOIN_LIMITS, MISS_LIMIT } from "./limits";
import {
  createRoomService,
  EMPTY_IN_USE_MS,
  IN_USE_MS,
  MARK_SEEN_EVERY_MS,
  SEAT_IDLE_MS,
  VOTER_IDLE_MS,
  type RoomView,
} from "./service";
import {
  createSongSearch,
  SEARCH_BUDGET,
  type SongSearch,
} from "./song-search";
import { MemoryStore } from "./store";
import { MemoryUsageStore } from "./usage-store";

let clock: number;
let store: MemoryStore;
let usage: MemoryUsageStore;
let ids: number;
let rng: Rng;
let lookups: string[];
let answer: LookupResult | null;
let api: HttpApi;

/** One server; servers share the stores. */
function build(options: { search?: SongSearch; maxRooms?: number } = {}) {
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
    rng,
    now: () => clock,
    newId: () => `id-${++ids}`,
    sleep: async () => {},
    maxRooms: options.maxRooms,
  });
  return createHttpApi(service, {
    secret: "test-secret",
    usage,
    secureCookies: true,
    now: () => clock,
    addresslessUnlimited: true,
  });
}

beforeEach(() => {
  clock = 1_000_000_000_000;
  store = new MemoryStore(() => clock);
  usage = new MemoryUsageStore();
  ids = 0;
  rng = seededRng(7);
  lookups = [];
  answer = null;
  api = build();
});

afterEach(() => void vi.restoreAllMocks());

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
        { type: "remove-guest", memberId: "id-2" },
        { type: "end" },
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

  it("works at once for a new host, and says kindly when it rests", async () => {
    const provider = { search: async () => [testTrack("a")] };
    api = build({
      search: createSongSearch({ provider, usage, now: () => clock }),
    });
    const host = new Browser();
    await host.create();
    for (let i = 0; i < SEARCH_BUDGET.party; i++) {
      expect((await host.search(`song${i}`)).status).toBe(200);
      clock += 10_000;
    }
    const { status, body } = await host.search("another");
    expect(status).toBe(429);
    expect(body.error.message).toBe(
      "Search is resting for today. Paste a YouTube link instead.",
    );
    expect((await host.add("a")).status).toBe(200);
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

  it("makes room at the cap with the stalest empty party", async () => {
    api = build({ maxRooms: 3 });
    const { host } = await party();
    const [first, second] = [new Browser(), new Browser()];
    await first.create();
    clock += 1000;
    await second.create();
    expect((await new Browser().create()).status).toBe(503);
    clock += EMPTY_IN_USE_MS;
    expect((await new Browser().create()).status).toBe(200);
    expect((await first.view()).status).toBe(404);
    for (const kept of [host, second])
      expect((await kept.view()).status).toBe(200);
  });

  it("keeps parties in use, then gives up empty ones first and the fullest last", async () => {
    api = build({ maxRooms: 3 });
    const { host: full } = await party();
    await full.add("b");
    const [withSong, empty] = [new Browser(), new Browser()];
    await withSong.create();
    await withSong.add("a");
    await empty.create();
    clock += IN_USE_MS - 1000;
    await empty.view();
    const refused = await new Browser().create();
    expect(refused.body.error.code).toBe("too-many-rooms");
    for (const kept of [full, withSong, empty])
      expect((await kept.view()).status).toBe(200);

    // Left alone, all three may go. Each newcomer is empty but just opened.
    clock += IN_USE_MS + 1000;
    for (const [i, next] of [empty, withSong, full].entries()) {
      const stored = async (b: Browser) => (await store.get(b.code)) !== null;
      expect((await new Browser().create()).status).toBe(200);
      expect(await stored(next)).toBe(false);
      for (const later of [empty, withSong, full].slice(i + 1))
        expect(await stored(later)).toBe(true);
    }
    expect((await new Browser().create()).status).toBe(503);
  });

  it("leaves clearing out old counts to the daily cleanup", async () => {
    const deleteExpired = vi.spyOn(usage, "deleteExpired");
    await new Browser("", "1.1.1.1").create();
    expect(deleteExpired).not.toHaveBeenCalled();
  });

  it("counts the parties an address starts across servers", async () => {
    const { limit, windowMs } = CREATE_LIMITS.hour;
    for (let i = 0; i < limit; i++) {
      api = build();
      expect((await new Browser("", "1.1.1.1").create()).status).toBe(200);
    }
    expect((await new Browser("", "1.1.1.1").create()).status).toBe(429);
    expect((await new Browser("", "2.2.2.2").create()).status).toBe(200);
    expect(JSON.stringify([...usage["counters"].keys()])).not.toMatch(
      /1\.1\.1\.1/,
    );
    clock += windowMs;
    expect((await new Browser("", "1.1.1.1").create()).status).toBe(200);
  });
});

/** Joins `count` guests from one address, a second apart. */
async function arrive(code: string, count: number, address: string) {
  const guests: Browser[] = [];
  for (let i = 0; i < count; i++) {
    const guest = new Browser(code, address);
    expect((await guest.join()).status).toBe(200);
    guests.push(guest);
    clock += 1000;
  }
  return guests;
}

describe("a big party on one Wi-Fi", () => {
  it("lets 60 guests in within two minutes, all from one address", async () => {
    const host = new Browser("", "1.1.1.1");
    await host.create();
    const started = clock;
    const guests = await arrive(host.code, 60, "1.1.1.1");
    expect(clock - started).toBeLessThanOrEqual(2 * 60_000);
    expect((await host.view()).body.guests).toBe(60);
    expect((await guests[59].add("a")).status).toBe(200);
  });

  it("can go on to the next party when the host ends this one", async () => {
    const host = new Browser("", "1.1.1.1");
    await host.create();
    const guests = await arrive(host.code, 70, "1.1.1.1");
    expect((await host.command({ type: "end" })).status).toBe(204);
    for (const guest of guests) expect((await guest.view()).status).toBe(404);
    await host.create();
    await arrive(host.code, 60, "1.1.1.1");
  });
});

describe("ending a party", () => {
  it("removes it for everyone at once", async () => {
    const { host, guest } = await party();
    await host.command({ type: "end" });
    for (const browser of [host, guest, new Browser(host.code)])
      expect((await browser.view()).status).toBe(404);
    expect((await guest.add("a")).status).toBe(404);
    expect((await host.command({ type: "end" })).status).toBe(404);
  });
});

describe("removing a guest", () => {
  it("takes their place, songs and votes, and keeps that seat out for a while", async () => {
    const { host, guest } = await party();
    await guest.add("a");
    const [ada] = (await host.view()).body.guestList;
    expect(ada).toMatchObject({ name: "Ada", waiting: 1 });
    const { body } = await host.command({
      type: "remove-guest",
      memberId: ada.id,
    });
    expect(body).toMatchObject({ guests: 0, queue: [], guestList: [] });
    expect((await guest.view()).body.you).toBeNull();
    expect((await guest.add("b")).status).toBe(403);
    const seen = (await store.lastSeen(host.code)).get(ada.id);
    clock += MARK_SEEN_EVERY_MS;
    await guest.view();
    expect((await store.lastSeen(host.code)).get(ada.id)).toEqual(seen);
    const again = await guest.join("Ada");
    expect(again.status).toBe(403);
    expect(again.body.error.message).toMatch(/host took you out.*10 minutes/);
    // Joining afresh with the code stays open, and so does this browser after the wait.
    expect((await new Browser(host.code).join("Ada")).status).toBe(200);
    clock += REJOIN_WAIT_MS;
    expect((await guest.join("Ada")).body.you.name).toBe("Ada");
  });
});

describe("a full party", () => {
  /** A full party whose last guest has just joined. */
  async function full() {
    const host = new Browser();
    await host.create();
    const { limit } = JOIN_LIMITS.arrival;
    const guests = [
      ...(await arrive(host.code, limit, "1.1.1.1")),
      ...(await arrive(host.code, MAX_MEMBERS - 1 - limit, "3.3.3.3")),
    ];
    return { host, guests, late: new Browser(host.code, "2.2.2.2") };
  }

  it("turns newcomers away while everyone is still here", async () => {
    const { guests, late } = await full();
    for (const guest of guests) await guest.view();
    expect((await late.join()).body.error.code).toBe("room-full");
  });

  it("gives a newcomer the seat of the guest longest away without songs or votes", async () => {
    const { host, guests, late } = await full();
    const [singer, voter, away, ...here] = guests;
    const { body } = await singer.add("a");
    await voter.command({ type: "vote", itemId: body.queue[0].id, vote: 1 });
    clock += SEAT_IDLE_MS;
    for (const guest of here) await guest.view();
    clock += 1000;
    expect((await late.join("Late")).status).toBe(200);
    expect((await away.view()).body.you).toBeNull();
    for (const guest of [singer, voter, ...here])
      expect((await guest.view()).body.you).not.toBeNull();
    expect((await host.view()).body.guests).toBe(MAX_MEMBERS - 1);
    expect((await new Browser(host.code, "2.2.2.2").join()).status).toBe(409);
  });

  it("gives up the seat of a guest who only voted after a longer while", async () => {
    const { guests, late } = await full();
    const [singer, voter, ...here] = guests;
    const { body } = await singer.add("a");
    await voter.command({ type: "vote", itemId: body.queue[0].id, vote: 1 });
    clock += VOTER_IDLE_MS;
    for (const guest of here) await guest.view();
    clock += 1000;
    expect((await late.join("Late")).status).toBe(200);
    expect((await voter.view()).body.you).toBeNull();
    expect((await singer.view()).body.you).not.toBeNull();
  });

  it("gives guests from before seats were recorded time to be seen", async () => {
    const { host, guests, late } = await full();
    store["seen"].clear();
    clock += SEAT_IDLE_MS + 1;
    expect((await late.join()).status).toBe(409);
    clock += SEAT_IDLE_MS + 1;
    for (const guest of guests.slice(1)) await guest.view();
    expect((await late.join()).status).toBe(200);
    expect((await guests[0].view()).body.you).toBeNull();
    expect((await host.view()).status).toBe(200);
  });

  it("still frees a seat when new sightings cannot be written down", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { guests, late } = await full();
    store["seen"].get(late.code)!.delete(guests[5].cookie.split(".")[1]);
    clock += SEAT_IDLE_MS + 1;
    vi.spyOn(store, "markSeen").mockRejectedValue(new Error("down"));
    expect((await late.join("Late")).body.you.name).toBe("Late");
  });

  it("answers that it is full when it cannot tell who is away", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { late } = await full();
    clock += SEAT_IDLE_MS + 1;
    vi.spyOn(store, "lastSeen").mockRejectedValueOnce(new Error("down"));
    expect((await late.join()).body.error.code).toBe("room-full");
    expect((await late.join()).status).toBe(200);
  });

  it("writes down a polling guest at most once a minute", async () => {
    const { guest } = await party();
    const id = guest.cookie.split(".")[1];
    const seen = async () => (await store.lastSeen(guest.code)).get(id)!;
    const joined = await seen();
    clock += MARK_SEEN_EVERY_MS - 1;
    await guest.view();
    expect(await seen()).toEqual(joined);
    clock += 1;
    const { version } = (await guest.view()).body;
    expect(await seen()).toEqual(new Date(clock));
    expect((await guest.view(`?since=${version}`)).status).toBe(204);
  });
});

describe("guessing codes", () => {
  it("is cut off per address, without shutting out people already in", async () => {
    const { host } = await party();
    const guest = new Browser(host.code, "1.1.1.1");
    await guest.join("Ada");
    const guesser = new Browser("BCDFGH", "1.1.1.1");
    const { limit, windowMs } = MISS_LIMIT;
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
