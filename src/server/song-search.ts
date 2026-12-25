import type { SearchProvider, Track } from "@/core";
import { ApiError } from "./errors";
import type { UsageStore } from "./usage-store";

const DAY_MS = 24 * 60 * 60 * 1000;

/** How long results are reused. Songs do not change much in a day, and every search costs quota. */
export const SEARCH_CACHE_MS = DAY_MS;

/**
 * Searches sent to the music service per UTC day; reused results are free. The service allows about 100.
 * One party, or one address, can only use a share of them. A search that fails is
 * given back.
 */
export const SEARCH_BUDGET = { total: 90, party: 20, address: 40 } as const;

/** Who is searching: the party's code, and the hashed client address (null when it is not limited). */
export interface Searcher {
  code: string;
  address: string | null;
}

/** Song search with a budget. */
export interface SongSearch {
  /** Songs matching `query`. Throws ApiError "search-resting" when the budget is used up. */
  search(query: string, searcher: Searcher): Promise<Track[]>;
}

/** Puts the shared cache and the daily budget in front of `provider`. */
export function createSongSearch(deps: {
  provider: SearchProvider;
  usage: UsageStore;
  now: () => number;
}): SongSearch {
  const { provider, usage, now } = deps;
  /** Searches under way, so a double tap costs one. */
  const running = new Map<string, Promise<Track[]>>();

  async function giveBack(keys: string[]): Promise<void> {
    for (const key of keys)
      try {
        await usage.giveBack(key);
      } catch (error) {
        console.error(`could not give back a search to ${key}:`, error);
      }
  }

  /** Counts one search; returns the counters it used, for `giveBack`. */
  async function spend({ code, address }: Searcher): Promise<string[]> {
    const at = new Date(now());
    const day = at.toISOString().slice(0, 10);
    const midnight = new Date(Date.parse(day) + DAY_MS);
    const budgets: { key: string; limit: number }[] = [
      { key: `search:${day}`, limit: SEARCH_BUDGET.total },
      { key: `search:${day}:party:${code}`, limit: SEARCH_BUDGET.party },
    ];
    if (address)
      budgets.push({
        key: `search:${day}:address:${address}`,
        limit: SEARCH_BUDGET.address,
      });
    const spent: string[] = [];
    for (const { key, limit } of budgets) {
      if (!(await usage.take(key, limit, at, midnight))) {
        await giveBack(spent);
        throw new ApiError(
          429,
          "search-resting",
          "Search is resting for today. Paste a YouTube link instead.",
        );
      }
      spent.push(key);
    }
    return spent;
  }

  async function run(query: string, searcher: Searcher): Promise<Track[]> {
    const saved = await usage.savedSearch(query, new Date(now()));
    if (saved) return saved;
    const spent = await spend(searcher);
    let tracks: Track[];
    try {
      tracks = await provider.search(query);
    } catch (error) {
      await giveBack(spent);
      throw error;
    }
    try {
      await usage.saveSearch(query, tracks, new Date(now() + SEARCH_CACHE_MS));
    } catch (error) {
      // The results are paid for: show them even when they cannot be kept.
      console.error("could not save search results:", error);
    }
    return tracks;
  }

  return {
    search(text, searcher) {
      const query = text.trim().toLowerCase().replace(/\s+/g, " ");
      const key = `${searcher.code}:${query}`;
      const existing = running.get(key);
      if (existing) return existing;
      const result = run(query, searcher).finally(() => running.delete(key));
      running.set(key, result);
      return result;
    },
  };
}
