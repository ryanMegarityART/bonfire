import { HOW_IT_WORKS_STEPS } from "../../src/lib/how-it-works";
import type { CameraKey, Caption, Device, Enter, Focus } from "./timeline";

/**
 * The how-to video's script: when each photo of the real app is shown (make.video.ts takes them), the
 * captions, and which screen the eye should be on. Change the words or the timing here.
 */
const SHOTS = {
  // 1. The TV shows a code; the host scans it with their phone and starts a party on it.
  tvCode: { device: "tv", at: 0 },
  hostOff: { device: "host", at: 0 },
  guestOff: { device: "guest", at: 0 },
  hostScan: { device: "host", at: 0.9, enter: "dip" },
  hostLink: { device: "host", at: 2.5, enter: "rise" },
  hostRemote: { device: "host", at: 3.8, enter: "slide" },
  tvReady: { device: "tv", at: 4.4, enter: "wipe" },
  hostQueued: { device: "host", at: 5.6 },
  hostPlaying: { device: "host", at: 6.4 },
  tvPlaying: { device: "tv", at: 6.7, enter: "wipe" },
  // 2. A friend scans the TV, joins and adds a song.
  guestScan: { device: "guest", at: 7.7, enter: "dip" },
  guestJoin: { device: "guest", at: 9.1, enter: "rise" },
  guestRoom: { device: "guest", at: 10.0, enter: "slide" },
  guestPasted: { device: "guest", at: 11.0 },
  guestAdded: { device: "guest", at: 11.9 },
  tvAdded: { device: "tv", at: 12.6 },
  // 3. They vote it up, and it climbs to the top of the queue.
  guestQueue: { device: "guest", at: 14.0, enter: "scroll" },
  guestVoted: { device: "guest", at: 15.1, enter: "reorder" },
  tvVoted: { device: "tv", at: 16.4, enter: "reorder" },
  // 4. The song on the TV ends; theirs plays next.
  tvNext: { device: "tv", at: 19.6, enter: "wipe" },
  guestNext: { device: "guest", at: 20.0, enter: "scroll" },
  hostNext: { device: "host", at: 20.2 },
} as const satisfies Record<
  string,
  { device: Device; at: number; enter?: Enter }
>;

export type ShotKey = keyof typeof SHOTS;

/** The app lists the same words under the video (HOW_IT_WORKS_STEPS). */
const CAPTIONS: Caption[] = [
  [0, 7.2],
  [7.2, 13.4],
  [13.4, 19.2],
  [19.2, 25.1],
].map(([from, to], i) => ({ from, to, text: HOW_IT_WORKS_STEPS[i] }));

const centre = { x: 0.5, y: 0.5 };

/** Close on the screen that matters, so its words can be read even on a phone. */
const CAMERA: CameraKey[] = [
  { at: 0, view: { device: null } },
  { at: 0.5, view: { device: "host", point: centre, fill: 1 } },
  { at: 3.9, view: { device: "tv", point: centre, fill: 0.95 } },
  { at: 7.2, view: { device: "guest", point: centre, fill: 1 } },
  // In on the box and "Add", at the bottom.
  {
    at: 10.4,
    view: { device: "guest", point: { x: 0.5, y: 0.76 }, fill: 1.6 },
  },
  { at: 12.2, view: { device: "tv", point: centre, fill: 0.95 } },
  // In on the queue and the vote.
  {
    at: 13.4,
    view: { device: "guest", point: { x: 0.5, y: 0.34 }, fill: 1.4 },
  },
  // The TV's queue, close enough to watch the song climb.
  { at: 15.9, view: { device: "tv", point: { x: 0.72, y: 0.45 }, fill: 1.3 } },
  { at: 18.6, view: { device: "tv", point: centre, fill: 0.95 } },
  // Out to everything as the new song plays everywhere.
  { at: 21.0, view: { device: null }, seconds: 1.4 },
];

const FOCUS: Focus[] = [
  { at: 0, device: null },
  { at: 0.5, device: "host" },
  { at: 3.9, device: "tv" },
  { at: 7.2, device: "guest" },
  { at: 12.2, device: "tv" },
  { at: 13.4, device: "guest" },
  { at: 15.9, device: "tv" },
  { at: 21.0, device: null },
];

export const STORY = {
  /** Seconds. Over the last 0.8 everything returns to the first frame, so it loops. */
  duration: 26,
  shots: SHOTS,
  captions: CAPTIONS,
  focus: FOCUS,
  camera: CAMERA,
  /** The short silent loop for elsewhere (a portfolio): voting through to the next song. */
  loop: { start: 14.4, end: 21.6 },
};
