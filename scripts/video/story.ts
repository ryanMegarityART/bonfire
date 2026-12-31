import type { Caption, Device, Focus } from "./timeline";

/**
 * The how-to video's script: when each photo of the real app is shown (make.video.ts takes them), the
 * captions, and which screen the eye should be on. Change the words or the timing here.
 */
const SHOTS = {
  // 1. The TV shows a code; the host scans it with their phone and starts a party on it.
  tvCode: { device: "tv", at: 0 },
  hostOff: { device: "host", at: 0 },
  guestOff: { device: "guest", at: 0 },
  hostScan: { device: "host", at: 0.8 },
  hostLink: { device: "host", at: 2.4 },
  hostRemote: { device: "host", at: 3.8 },
  tvReady: { device: "tv", at: 4.2 },
  hostQueued: { device: "host", at: 5.6 },
  hostPlaying: { device: "host", at: 6.4 },
  tvPlaying: { device: "tv", at: 6.7 },
  // 2. A friend scans the TV, joins and adds a song.
  guestScan: { device: "guest", at: 7.6 },
  guestJoin: { device: "guest", at: 9.0 },
  guestRoom: { device: "guest", at: 9.9 },
  guestPasted: { device: "guest", at: 10.9 },
  guestAdded: { device: "guest", at: 11.9 },
  tvAdded: { device: "tv", at: 12.3 },
  // 3. They vote it up, and it goes to the top of the queue.
  guestQueue: { device: "guest", at: 13.8 },
  guestVoted: { device: "guest", at: 15.0 },
  tvVoted: { device: "tv", at: 15.4 },
  // 4. The song on the TV ends; theirs plays next.
  tvNext: { device: "tv", at: 19.6 },
  guestNext: { device: "guest", at: 20.2 },
  hostNext: { device: "host", at: 20.4 },
} as const satisfies Record<string, { device: Device; at: number }>;

export type ShotKey = keyof typeof SHOTS;

const CAPTIONS: Caption[] = [
  { from: 0, to: 7.2, text: "Scan the TV to start a party" },
  { from: 7.2, to: 13.6, text: "Friends scan to add songs" },
  { from: 13.6, to: 19.2, text: "Vote a song up the queue" },
  { from: 19.2, to: 25.1, text: "The top song plays next" },
];

const FOCUS: Focus[] = [
  { at: 0, device: "tv" },
  { at: 0.6, device: "host" },
  { at: 4.0, device: "tv" },
  { at: 5.2, device: "host" },
  { at: 6.6, device: "tv" },
  { at: 7.4, device: "guest" },
  { at: 12.1, device: "tv" },
  { at: 13.6, device: "guest" },
  { at: 15.2, device: "tv" },
  { at: 20.0, device: null },
];

export const STORY = {
  /** Seconds. The last 0.8 fade back into the first frame, so it loops. */
  duration: 26,
  shots: SHOTS,
  captions: CAPTIONS,
  focus: FOCUS,
  /** The short silent loop for elsewhere (a portfolio): voting through to the next song. */
  loop: { start: 13.5, end: 21.0 },
};
