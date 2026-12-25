import type { Track } from "./track";

/** A made-up track for tests; its id is a valid YouTube id. */
export function testTrack(name: string): Track {
  return {
    provider: "youtube",
    id: name.padEnd(11, "_").slice(0, 11),
    title: `Song ${name}`,
    artist: "Test Artist",
    artworkUrl: null,
  };
}
