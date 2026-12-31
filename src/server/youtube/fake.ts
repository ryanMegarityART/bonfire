import type { FetchLike } from "./provider";

/**
 * Made-up songs for the how-to video (`npm run video`): invented titles and artists, so no real music,
 * artist or artwork appears in it. Ids are valid YouTube ids that the video's fake player recognises.
 */
export const DEMO_SONGS: Readonly<Record<string, [string, string]>> = {
  bfDemoSong1: ["Lanterns on the Water", "The Low Embers"],
  bfDemoSong2: ["Paper Moon Parade", "Juniper Coast"],
  bfDemoSong3: ["Static in the Orchard", "Marlow & the Kites"],
  bfDemoSong4: ["Midnight Bicycle", "Sunday Radio Club"],
};

/**
 * Stands in for YouTube's oEmbed endpoint in end-to-end tests (BONFIRE_FAKE_YOUTUBE=1, local development
 * only). Every id exists and is titled "Song <id>", except ids starting "noembed", which are refused, and
 * the made-up songs of DEMO_SONGS.
 */
export const fakeYouTubeFetch: FetchLike = async (url) => {
  const watchUrl = new URL(url).searchParams.get("url") ?? "";
  const id = new URL(watchUrl).searchParams.get("v") ?? "";
  if (id.startsWith("noembed")) return new Response("", { status: 401 });
  const [title, author_name] = DEMO_SONGS[id] ?? [`Song ${id}`, "Test Artist"];
  return Response.json({ title, author_name });
};
