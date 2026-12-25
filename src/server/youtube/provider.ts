import { z } from "zod";
import {
  isYouTubeId,
  parseYouTubeLink,
  YOUTUBE,
  type LookupResult,
  type MusicProvider,
  type Track,
} from "@/core";
import { readTextLimited } from "../read-limited";

/** The part of `fetch` the YouTube code uses, so tests can fake it. */
export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

/** YouTube's public oEmbed endpoint. The host is fixed: a guest's text never decides what is fetched. */
const OEMBED_URL = "https://www.youtube.com/oembed";
const TIMEOUT_MS = 5000;
const MAX_RESPONSE_BYTES = 32 * 1024;
const MAX_TEXT_LENGTH = 200;

/** Text from YouTube made safe to store: one line, no control characters, bounded. */
export function tidyText(text: string): string {
  const line = text.replace(/[\p{Cc}\p{Cf}]+/gu, " ").replace(/\s+/g, " ");
  return [...line.trim()].slice(0, MAX_TEXT_LENGTH).join("");
}

/** A Track for a valid video id. The artwork URL is built from the id, not taken from a response. */
export function youtubeTrack(
  id: string,
  title: string,
  channel: string,
): Track {
  return {
    provider: YOUTUBE,
    id,
    title: tidyText(title) || "Untitled video",
    // YouTube names its automatic artist channels "Artist - Topic".
    artist: tidyText(channel).replace(/ - Topic$/, ""),
    artworkUrl: `https://i.ytimg.com/vi/${id}/mqdefault.jpg`,
  };
}

const oembedSchema = z.object({
  title: z.string(),
  author_name: z.string().default(""),
});

/** Songs from YouTube links, described by YouTube's oEmbed endpoint. Needs no API key. */
export function createYouTubeProvider(fetchImpl: FetchLike): MusicProvider {
  return {
    id: YOUTUBE,
    parseLink: parseYouTubeLink,
    async lookup(trackId): Promise<LookupResult> {
      if (!isYouTubeId(trackId)) return { ok: false, reason: "not-found" };
      const watchUrl = `https://www.youtube.com/watch?v=${trackId}`;
      try {
        const response = await fetchImpl(
          `${OEMBED_URL}?format=json&url=${encodeURIComponent(watchUrl)}`,
          { redirect: "error", signal: AbortSignal.timeout(TIMEOUT_MS) },
        );
        // 401 and 403: the owner has switched embedding off, or the video is private.
        if (response.status === 401 || response.status === 403)
          return { ok: false, reason: "not-playable" };
        if (response.status === 400 || response.status === 404)
          return { ok: false, reason: "not-found" };
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const body = oembedSchema.parse(
          JSON.parse(await readTextLimited(response, MAX_RESPONSE_BYTES)),
        );
        return {
          ok: true,
          track: youtubeTrack(trackId, body.title, body.author_name),
        };
      } catch (error) {
        console.error(`YouTube oEmbed lookup of ${trackId} failed:`, error);
        return { ok: false, reason: "unavailable" };
      }
    },
  };
}
