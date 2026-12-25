import type { FetchLike } from "./provider";

/**
 * Stands in for YouTube's oEmbed endpoint in end-to-end tests (BONFIRE_FAKE_YOUTUBE=1, local development
 * only). Every id exists and is titled "Song <id>", except ids starting "noembed", which are refused.
 */
export const fakeYouTubeFetch: FetchLike = async (url) => {
  const watchUrl = new URL(url).searchParams.get("url") ?? "";
  const id = new URL(watchUrl).searchParams.get("v") ?? "";
  if (id.startsWith("noembed")) return new Response("", { status: 401 });
  return Response.json({ title: `Song ${id}`, author_name: "Test Artist" });
};
