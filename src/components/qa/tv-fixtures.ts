import type { TvFixture } from "@/tv/client";
import { FIXTURES } from "./fixtures";

const view = FIXTURES.guest.view;

/** A made-up cover in two colours, so the screenshots need no network and show no real artwork. */
const cover = (from: string, to: string) =>
  `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="${from}"/><circle cx="215" cy="110" r="90" fill="${to}"/></svg>`,
  )}`;

/** Covers for the first songs; the third has none, and shows the note. */
const COVERS = [cover("#1d3557", "#e9c46a"), cover("#7b2cbf", "#ff9e00")];

const playing = {
  ...view,
  you: null,
  isPlayer: true,
  queue: view.queue.map((item, index) => ({
    ...item,
    track: { ...item.track, artworkUrl: COVERS[index] ?? null },
  })),
};

/** Made-up TV screens for /qa/tv-pair, /qa/tv-play (a song playing) and /qa/tv-press (OK needed for sound). */
export const TV_FIXTURES = {
  pair: { pair: { code: "482193", key: "abcDEF123_-45678" } },
  play: { party: { code: view.code, view: playing } },
  press: { party: { code: view.code, view: playing, needsTap: true } },
} satisfies Record<string, TvFixture>;
