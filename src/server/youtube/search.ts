import { z } from "zod";
import { isYouTubeId, type SearchProvider } from "@/core";
import { readTextLimited } from "../read-limited";
import { youtubeTrack, type FetchLike } from "./provider";

const SEARCH_URL = "https://www.googleapis.com/youtube/v3/search";
const TIMEOUT_MS = 5000;
const MAX_RESPONSE_BYTES = 256 * 1024;
const RESULTS = 8;

const searchSchema = z.object({
  items: z.array(
    z.object({
      id: z.object({ videoId: z.string().optional() }),
      snippet: z.object({ title: z.string(), channelTitle: z.string() }),
    }),
  ),
});

const ENTITIES: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
};

/** The Data API sends titles HTML-escaped; React escapes again, so undo the five it uses. */
function unescapeHtml(text: string): string {
  return text.replace(/&(?:amp|lt|gt|quot|#39);/g, (e) => ENTITIES[e]);
}

/**
 * Search through the official YouTube Data API: embeddable music videos only. Each search costs 100 of
 * the key's 10,000 free daily units, so it is only called through `createSongSearch`. Throws when YouTube refuses or fails.
 */
export function createYouTubeSearch(
  apiKey: string,
  fetchImpl: FetchLike,
): SearchProvider {
  return {
    async search(query) {
      const params = new URLSearchParams({
        part: "snippet",
        type: "video",
        videoEmbeddable: "true",
        videoCategoryId: "10",
        maxResults: String(RESULTS),
        q: query,
      });
      const response = await fetchImpl(`${SEARCH_URL}?${params}`, {
        redirect: "error",
        signal: AbortSignal.timeout(TIMEOUT_MS),
        // In a header, not the URL, so the key never shows up in a logged address.
        headers: { "X-Goog-Api-Key": apiKey },
      });
      if (!response.ok)
        throw new Error(
          `YouTube search answered HTTP ${response.status}; 403 usually means today's quota is used up or YOUTUBE_API_KEY is not allowed to use the YouTube Data API`,
        );
      const body = searchSchema.parse(
        JSON.parse(await readTextLimited(response, MAX_RESPONSE_BYTES)),
      );
      return body.items.flatMap(({ id, snippet }) =>
        id.videoId && isYouTubeId(id.videoId)
          ? [
              youtubeTrack(
                id.videoId,
                unescapeHtml(snippet.title),
                unescapeHtml(snippet.channelTitle),
              ),
            ]
          : [],
      );
    },
  };
}
