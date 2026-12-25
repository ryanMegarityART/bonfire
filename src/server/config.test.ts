import { expect, it } from "vitest";
import { fakeYouTube, isLocalDev, storeKind, youtubeApiKey } from "./config";

it("keeps rooms in memory only in local development", () => {
  expect(storeKind({ DATABASE_URL: "postgres://x" })).toBe("postgres");
  expect(storeKind({ NODE_ENV: "development" })).toBe("memory");
  expect(storeKind({ NODE_ENV: "production" })).toBe("none");
  expect(storeKind({})).toBe("none");
});

it("is never local development on Vercel by accident", () => {
  expect(isLocalDev({ NODE_ENV: "development", VERCEL: "1" })).toBe(false);
  expect(isLocalDev({ BONFIRE_DEV: "1", VERCEL: "1" })).toBe(false);
  expect(isLocalDev({ BONFIRE_DEV: "1" })).toBe(true);
});

it("fakes YouTube only in local development", () => {
  const flag = { BONFIRE_FAKE_YOUTUBE: "1" };
  expect(fakeYouTube({ ...flag, NODE_ENV: "development" })).toBe(true);
  expect(fakeYouTube({ ...flag, NODE_ENV: "production" })).toBe(false);
  expect(fakeYouTube({ NODE_ENV: "development" })).toBe(false);
});

it("treats an empty API key as none", () => {
  expect(youtubeApiKey({ YOUTUBE_API_KEY: " " })).toBeUndefined();
  expect(youtubeApiKey({ YOUTUBE_API_KEY: "k" })).toBe("k");
});
