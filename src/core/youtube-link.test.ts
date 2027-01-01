import { describe, expect, it } from "vitest";
import { looksLikeLink, parseYouTubeLink, youTubeLinkTo } from "./youtube-link";

const ID = "dQw4w9WgXcQ";

describe("parseYouTubeLink", () => {
  it.each([
    `https://www.youtube.com/watch?v=${ID}`,
    `http://youtube.com/watch?v=${ID}`,
    `https://m.youtube.com/watch?v=${ID}&t=42s`,
    `https://www.youtube.com/watch?list=PL123&v=${ID}&index=3`,
    `https://music.youtube.com/watch?v=${ID}&si=abc`,
    `https://youtu.be/${ID}`,
    `https://youtu.be/${ID}?si=xyz&t=10`,
    `https://www.youtube.com/shorts/${ID}`,
    `https://youtube.com/shorts/${ID}?feature=share`,
    `https://www.youtube.com/live/${ID}`,
    `https://www.youtube.com/embed/${ID}`,
    `youtu.be/${ID}`,
    `www.youtube.com/watch?v=${ID}`,
    `  https://youtu.be/${ID}\n`,
    `Listen to this! https://youtu.be/${ID} so good`,
    `HTTPS://YouTu.be/${ID}`,
    `HTTP://www.youtube.com/watch?v=${ID}`,
    `HTTP://M.YouTube.com/watch?v=${ID}`,
    `m.youtube.com/watch?v=${ID}`,
    `music.youtube.com/watch?v=${ID}`,
    `https://m.youtube.com/shorts/${ID}`,
  ])("finds the id in %j", (text) => {
    expect(parseYouTubeLink(text)).toBe(ID);
  });

  it.each([
    "",
    "never gonna give you up",
    ID,
    "https://www.youtube.com/",
    "https://www.youtube.com/watch",
    "https://www.youtube.com/watch?v=short",
    `https://www.youtube.com/watch?v=${ID}extra`,
    "https://www.youtube.com/watch?v=dQw4w9WgXc%2F",
    "https://www.youtube.com/watch?v=<script>al",
    "https://www.youtube.com/playlist?list=PL123",
    "https://www.youtube.com/@somebody",
    `https://youtu.be/${ID}/more`,
    `https://youtube.com.evil.example/watch?v=${ID}`,
    `https://evilyoutube.com/watch?v=${ID}`,
    `https://evil.example/?u=https://youtu.be/${ID}`,
    `https://youtube.com@evil.example/watch?v=${ID}`,
    `https://user:pass@youtube.com/watch?v=${ID}`,
    `https://youtube.com:8443/watch?v=${ID}`,
    `javascript:alert("youtu.be/${ID}")`,
    `ftp://youtube.com/watch?v=${ID}`,
    `https://vimeo.com/${ID}`,
  ])("refuses %j", (text) => {
    expect(parseYouTubeLink(text)).toBeNull();
  });
});

it.each([
  ["https://youtu.be/dQw4w9WgXcQ", true],
  ["youtube.com/playlist?list=PL123", true],
  ["Listen to this https://example.com/song", true],
  ["www.example.com", true],
  ["m.youtube.com/watch?v=dQw4w9WgXcQ", true],
  ["Music.YouTube.com/playlist?list=PL123", true],
  ["HTTP://m.youtube.com/@somebody", true],
  ["HTTP://example.com", true],
  ["listen: youtu.be/dQw4w9WgXcQ", true],
  ["youtube.com", false],
  ["notyoutube.com/watch", false],
  ["low tide marisol vega", false],
  ["youtube", false],
  ["AC/DC", false],
  ["", false],
])("tells a link from words to search for: %s", (text, expected) => {
  expect(looksLikeLink(text)).toBe(expected);
});

it("makes links it can read back", () => {
  expect(parseYouTubeLink(youTubeLinkTo(ID))).toBe(ID);
});
