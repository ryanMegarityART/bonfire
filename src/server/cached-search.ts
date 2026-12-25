import type { SearchProvider, Track } from "@/core";

/** How long results are reused. Songs do not change much in a day, and every search costs quota. */
export const SEARCH_CACHE_MS = 24 * 60 * 60 * 1000;
const MAX_ENTRIES = 500;

/**
 * Remembers results per query (ignoring case and spacing), and lets simultaneous identical searches
 * share one call. Failures are not remembered. Per server instance, in memory.
 */
export function cachedSearch(
  inner: SearchProvider,
  now: () => number = Date.now,
): SearchProvider {
  const entries = new Map<string, { at: number; result: Promise<Track[]> }>();
  return {
    search(query) {
      const key = query.trim().toLowerCase().replace(/\s+/g, " ");
      const cached = entries.get(key);
      if (cached && cached.at > now() - SEARCH_CACHE_MS) return cached.result;
      const result = inner.search(query);
      entries.delete(key);
      entries.set(key, { at: now(), result });
      result.catch(() => {
        if (entries.get(key)?.result === result) entries.delete(key);
      });
      // Oldest first: Map keeps insertion order.
      if (entries.size > MAX_ENTRIES)
        entries.delete(entries.keys().next().value!);
      return result;
    },
  };
}
