import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SearchProvider } from "@/core";
import { cachedSearch, SEARCH_CACHE_MS } from "../cached-search";
import { createYouTubeProvider, type FetchLike } from "./provider";
import { createYouTubeSearch } from "./search";

const ID = "dQw4w9WgXcQ";
beforeEach(() => void vi.spyOn(console, "error").mockImplementation(() => {}));
afterEach(() => void vi.restoreAllMocks());

const answering = (response: () => Response) =>
  vi.fn<FetchLike>(async () => response());

describe("YouTube oEmbed lookup", () => {
  it("asks YouTube's fixed address about the id, and tidies the answer", async () => {
    const fetch = answering(() =>
      Response.json({
        title: "  Never\u0000 Gonna\n Give You Up ",
        author_name: "Rick Astley - Topic",
        thumbnail_url: "https://evil.example/x.jpg",
      }),
    );
    const result = await createYouTubeProvider(fetch).lookup(ID);
    expect(result).toEqual({
      ok: true,
      track: {
        provider: "youtube",
        id: ID,
        title: "Never Gonna Give You Up",
        artist: "Rick Astley",
        artworkUrl: `https://i.ytimg.com/vi/${ID}/mqdefault.jpg`,
      },
    });
    const [url, init] = fetch.mock.calls[0];
    expect(new URL(url).origin).toBe("https://www.youtube.com");
    expect(new URL(url).searchParams.get("url")).toBe(
      `https://www.youtube.com/watch?v=${ID}`,
    );
    expect(init).toMatchObject({ redirect: "error" });
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it.each([
    [400, "not-found"],
    [404, "not-found"],
    [401, "not-playable"],
    [403, "not-playable"],
    [500, "unavailable"],
    [429, "unavailable"],
  ])("turns HTTP %i into %s", async (status, reason) => {
    const fetch = answering(() => new Response("", { status }));
    expect(await createYouTubeProvider(fetch).lookup(ID)).toEqual({
      ok: false,
      reason,
    });
  });

  it.each([
    ["not JSON", () => new Response("<html>")],
    ["the wrong shape", () => Response.json({ title: 7 })],
    ["far too big", () => Response.json({ title: "x".repeat(40_000) })],
  ])("calls an answer that is %s unavailable", async (_, response) => {
    expect(await createYouTubeProvider(answering(response)).lookup(ID)).toEqual(
      { ok: false, reason: "unavailable" },
    );
  });

  it("calls a timeout unavailable, and never fetches a bad id", async () => {
    const fetch = vi.fn<FetchLike>().mockRejectedValue(new Error("timeout"));
    const provider = createYouTubeProvider(fetch);
    expect(await provider.lookup(ID)).toMatchObject({ reason: "unavailable" });
    fetch.mockClear();
    expect(await provider.lookup("../../x")).toMatchObject({ ok: false });
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("YouTube search", () => {
  it("keeps the key out of the address and reads the results", async () => {
    const fetch = answering(() =>
      Response.json({
        items: [
          {
            id: { videoId: ID },
            snippet: { title: "Rock &amp; Roll &#39;72", channelTitle: "A" },
          },
          { id: {}, snippet: { title: "A channel", channelTitle: "B" } },
        ],
      }),
    );
    const tracks = await createYouTubeSearch("k3y", fetch).search("rock");
    expect(tracks).toHaveLength(1);
    expect(tracks[0]).toMatchObject({ id: ID, title: "Rock & Roll '72" });
    const [url, init] = fetch.mock.calls[0];
    expect(url).not.toContain("k3y");
    expect(init?.headers).toEqual({ "X-Goog-Api-Key": "k3y" });
  });

  it("explains a refusal", async () => {
    const fetch = answering(() => new Response("", { status: 403 }));
    await expect(createYouTubeSearch("k", fetch).search("x")).rejects.toThrow(
      /403.*quota/,
    );
  });
});

describe("cachedSearch", () => {
  it("asks once per query a day, and again after a failure", async () => {
    let clock = 0;
    const inner = { search: vi.fn<SearchProvider["search"]>() };
    inner.search.mockRejectedValueOnce(new Error("down")).mockResolvedValue([]);
    const search = cachedSearch(inner, () => clock);
    await expect(search.search("abba")).rejects.toThrow("down");
    await search.search("abba");
    await search.search("  ABBA ");
    expect(inner.search).toHaveBeenCalledTimes(2);
    clock = SEARCH_CACHE_MS + 1;
    await search.search("abba");
    expect(inner.search).toHaveBeenCalledTimes(3);
  });
});
