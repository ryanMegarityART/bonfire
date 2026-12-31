import { expect, it } from "vitest";
import { DEMO_SONGS, fakeYouTubeFetch } from "./fake";

const lookup = async (id: string) =>
  fakeYouTubeFetch(
    `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}`,
  );

it("names the video's made-up songs, and every other id 'Song <id>'", async () => {
  expect(await (await lookup("bfDemoSong4")).json()).toEqual({
    title: "Midnight Bicycle",
    author_name: "Sunday Radio Club",
  });
  expect(await (await lookup("songone_001")).json()).toEqual({
    title: "Song songone_001",
    author_name: "Test Artist",
  });
  expect((await lookup("noembed_001")).status).toBe(401);
  for (const id of Object.keys(DEMO_SONGS)) expect(id).toMatch(/^[\w-]{11}$/);
});
