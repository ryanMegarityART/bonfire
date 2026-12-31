/**
 * The how-to video (made by `npm run video`, see docs/video.md): its steps as text, its files, and
 * whether this browser has already been offered it.
 */

/** The video's captions, in order; the video shows the same words, and the page lists them as text. */
export const HOW_IT_WORKS_STEPS = [
  "Scan the TV to start a party",
  "Friends scan to add songs",
  "Vote a song up the queue",
  "The top song plays next",
] as const;

/** Its length in seconds, as said on the buttons. */
export const HOW_IT_WORKS_SECONDS = 26;

export type VideoShape = "wide" | "tall";

/** The files for one shape, served from public/video. */
export function howItWorksFiles(shape: VideoShape) {
  const base = `/video/how-it-works-${shape}`;
  return {
    webm: `${base}.webm`,
    mp4: `${base}.mp4`,
    poster: `${base}.jpg`,
    captions: "/video/how-it-works.vtt",
  };
}

/** Upright for a screen taller than it is wide (a phone held upright), wide otherwise. */
export const shapeFor = (portrait: boolean): VideoShape =>
  portrait ? "tall" : "wide";

const KEY = "bonfire:how-it-works-offered";

/** Whether this browser has been offered the video before. True when storage is refused, so it never nags. */
export function wasOffered(): boolean {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return true;
  }
}

/** Remembers that the video has been offered here. */
export function markOffered(): void {
  try {
    localStorage.setItem(KEY, "1");
  } catch {
    // Private browsing can refuse storage; wasOffered then says yes anyway.
  }
}
