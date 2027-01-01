import { beforeEach, expect, it, vi } from "vitest";
import type { SearchProvider } from "@/core";
import {
  createSongSearch,
  SEARCH_BUDGET,
  SEARCH_CACHE_MS,
  type SongSearch,
} from "./song-search";
import { MemoryUsageStore } from "./usage-store";

const NOON = Date.parse("2026-12-25T12:00:00Z");
let clock: number;
let usage: MemoryUsageStore;
let provider: { search: ReturnType<typeof vi.fn<SearchProvider["search"]>> };
let songs: SongSearch;

/** One server; servers share `usage`. */
const server = () => createSongSearch({ provider, usage, now: () => clock });
const by = (code: string, address: string | null = null) => ({ code, address });
const resting = { code: "search-resting", status: 429 };

/** Uses up `count` searches, all different, as `who`. */
async function spend(count: number, who: ReturnType<typeof by>) {
  for (let i = 0; i < count; i++)
    await songs.search(`${who.code} ${who.address} ${i}`, who);
}

beforeEach(() => {
  clock = NOON;
  usage = new MemoryUsageStore();
  provider = { search: vi.fn<SearchProvider["search"]>(async () => []) };
  songs = server();
});

it("asks once per query a day across servers, and again after a failure", async () => {
  provider.search.mockRejectedValueOnce(new Error("down"));
  await expect(songs.search("abba", by("A"))).rejects.toThrow("down");
  await songs.search("abba", by("A"));
  await server().search("  ABBA ", by("B"));
  expect(provider.search).toHaveBeenCalledTimes(2);
  clock += SEARCH_CACHE_MS;
  await songs.search("abba", by("A"));
  expect(provider.search).toHaveBeenCalledTimes(3);
});

it("shares one call between identical searches at the same moment", async () => {
  await Promise.all([
    songs.search("abba", by("A")),
    songs.search("abba", by("A")),
  ]);
  expect(provider.search).toHaveBeenCalledTimes(1);
});

it("rests for a party that has had its share, and not for the others", async () => {
  await spend(SEARCH_BUDGET.party, by("A"));
  await expect(songs.search("one more", by("A"))).rejects.toMatchObject(
    resting,
  );
  // Saved results stay free, and another party is not affected.
  await songs.search("A null 0", by("A"));
  await songs.search("one more", by("B"));
});

it("gives one address a share too, however many parties it has", async () => {
  await spend(SEARCH_BUDGET.party, by("A", "home"));
  await spend(SEARCH_BUDGET.address - SEARCH_BUDGET.party, by("B", "home"));
  await expect(songs.search("x", by("C", "home"))).rejects.toMatchObject(
    resting,
  );
  await songs.search("x", by("C", "elsewhere"));
});

it("stops at the day's total and starts again at midnight UTC", async () => {
  for (let i = 0; i < SEARCH_BUDGET.total; i++)
    await songs.search(`song ${i}`, by(`P${i % 10}`));
  await expect(songs.search("x", by("NEW"))).rejects.toMatchObject(resting);
  expect(provider.search).toHaveBeenCalledTimes(SEARCH_BUDGET.total);
  clock = Date.parse("2026-12-26T00:00:00Z");
  await songs.search("x", by("NEW"));
});

it("gives a search back when the service fails", async () => {
  const home = by("A", "home");
  await spend(SEARCH_BUDGET.party - 1, home);
  provider.search.mockRejectedValue(new Error("down"));
  for (let i = 0; i < 5; i++)
    await expect(songs.search("x", home)).rejects.toThrow("down");
  provider.search.mockResolvedValue([]);
  await songs.search("x", home);
  await expect(songs.search("y", home)).rejects.toMatchObject(resting);
});

it("takes nothing from the total or the party for a search it refuses", async () => {
  await spend(SEARCH_BUDGET.party, by("A", "home"));
  await spend(SEARCH_BUDGET.address - SEARCH_BUDGET.party, by("B", "home"));
  for (let i = 0; i < SEARCH_BUDGET.total; i++) {
    const who = i % 2 ? by("A", "elsewhere") : by("C", "home");
    await expect(songs.search(`no ${i}`, who)).rejects.toMatchObject(resting);
  }
  await spend(SEARCH_BUDGET.party, by("C", "elsewhere"));
});
