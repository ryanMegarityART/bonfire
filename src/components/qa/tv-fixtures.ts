import type { TvFixture } from "@/tv/client";
import { FIXTURES } from "./fixtures";

const view = FIXTURES.guest.view;

/** Made-up TV screens for /qa/tv-pair and /qa/tv-play. */
export const TV_FIXTURES = {
  pair: { pair: { code: "482193" } },
  play: {
    party: {
      code: view.code,
      view: { ...view, you: null, isPlayer: true },
      needsTap: true,
    },
  },
} satisfies Record<string, TvFixture>;
