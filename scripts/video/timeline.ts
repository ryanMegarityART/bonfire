/**
 * The how-to video's timeline: stills of the real screens placed in time, and what each frame shows.
 * Pure, so the flat video (stage.ts), the per-screen recordings and the Blender scene all read it the same way.
 */

/** The three screens in the video: the TV, the host's phone and a friend's phone. */
export const DEVICES = ["tv", "host", "guest"] as const;
export type Device = (typeof DEVICES)[number];

/** A point on a screen, as fractions of its width and height. */
export interface Point {
  x: number;
  y: number;
}

/** A still of one screen, shown from `at` seconds until the next still of that screen. */
export interface Shot {
  /** The story's name for this still (story.ts). */
  key: string;
  device: Device;
  at: number;
  /** File name of the still, relative to the capture folder. */
  image: string;
  /** A finger taps here just before this still appears: the tap that led to it. */
  tap?: Point;
  /** The phone's camera points at this image (a QR code on the TV) instead of showing the still. */
  scan?: string;
}

export interface Caption {
  from: number;
  to: number;
  text: string;
}

/** Which screen the eye should be on from `at`; the others dim a little. Null: all equal. */
export interface Focus {
  at: number;
  device: Device | null;
}

export interface Timeline {
  /** Seconds; the last frame is shown at `duration` and equals the first, so the video loops. */
  duration: number;
  shots: Shot[];
  captions: Caption[];
  focus: Focus[];
}

/** How long one still takes to fade into the next. */
export const FADE = 0.25;
/** How long a caption takes to fade in or out. */
export const CAPTION_FADE = 0.35;
/** How long the end takes to fade back into the start, so the loop has no jump. */
export const LOOP_FADE = 0.8;
/** A tap: the finger lands this long before the still changes, and lifts after it. */
export const TAP_BEFORE = 0.45;
export const TAP_AFTER = 0.3;
/** Brightness of a screen the eye should not be on. */
export const DIMMED = 0.55;
/** A camera aimed at a QR code shows it this long before the scanned page opens. */
export const SCAN_LENGTH = 1.4;

export interface Layer {
  image: string;
  opacity: number;
}

export interface Tap extends Point {
  /** 0 as the finger lands, 1 once it has lifted. */
  progress: number;
}

export interface ScreenState {
  /** Bottom first; the first layer is opaque, each later one is drawn over it with its opacity. */
  layers: Layer[];
  tap: Tap | null;
  /** The camera view of a QR code, with its opacity and how far into the scan it is (0 to 1). */
  scan: { image: string; opacity: number; progress: number } | null;
  /** 1 for the screen the eye should be on, DIMMED for the others. */
  brightness: number;
}

export interface State {
  screens: Record<Device, ScreenState>;
  caption: { text: string; opacity: number } | null;
}

/** A frame: one state, or two while the end fades into the start (the second drawn over the first). */
export type Frame = { opacity: number; state: State }[];

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
/** Eases in and out, for fades and movement that should feel calm. */
export const ease = (v: number) => {
  const t = clamp01(v);
  return t * t * (3 - 2 * t);
};

/** Throws when the timeline cannot be played: every screen needs a still at 0, in time order. */
export function checkTimeline(timeline: Timeline): void {
  for (const device of DEVICES) {
    const shots = timeline.shots.filter((s) => s.device === device);
    if (shots[0]?.at !== 0)
      throw new Error(`The ${device} screen needs a still at 0 seconds.`);
    for (let i = 1; i < shots.length; i++)
      if (shots[i].at < shots[i - 1].at)
        throw new Error(
          `The ${device} stills are out of order at ${shots[i].at}s.`,
        );
  }
  for (const s of timeline.shots)
    if (s.at > timeline.duration - LOOP_FADE)
      throw new Error(`A still at ${s.at}s is inside the closing fade.`);
}

function screenAt(timeline: Timeline, device: Device, t: number): ScreenState {
  const shots = timeline.shots.filter((s) => s.device === device);
  let index = 0;
  for (let i = 0; i < shots.length; i++) if (shots[i].at <= t) index = i;
  const shot = shots[index];
  const previous = shots[index - 1];
  const fadeIn = previous ? ease((t - shot.at) / FADE) : 1;

  const layers: Layer[] = [];
  const scan = shot.scan
    ? {
        image: shot.scan,
        opacity: fadeIn,
        progress: clamp01((t - shot.at) / SCAN_LENGTH),
      }
    : previous?.scan && fadeIn < 1
      ? { image: previous.scan, opacity: 1 - fadeIn, progress: 1 }
      : null;
  if (previous && fadeIn < 1)
    layers.push({ image: previous.image, opacity: 1 });
  layers.push({ image: shot.image, opacity: layers.length ? fadeIn : 1 });

  // A tap belongs to the still it leads to, so it can start before that still does.
  let tap: Tap | null = null;
  for (const s of shots) {
    if (!s.tap) continue;
    const progress = (t - (s.at - TAP_BEFORE)) / (TAP_BEFORE + TAP_AFTER);
    if (progress >= 0 && progress <= 1) tap = { ...s.tap, progress };
  }

  return { layers, tap, scan, brightness: brightnessAt(timeline, device, t) };
}

function brightnessAt(timeline: Timeline, device: Device, t: number): number {
  const level = (focus: Focus | undefined) =>
    !focus || focus.device === null || focus.device === device ? 1 : DIMMED;
  let index = -1;
  for (let i = 0; i < timeline.focus.length; i++)
    if (timeline.focus[i].at <= t) index = i;
  const now = level(timeline.focus[index]);
  if (index < 0) return now;
  const before = level(timeline.focus[index - 1]);
  const k = ease((t - timeline.focus[index].at) / (FADE * 2));
  return before + (now - before) * k;
}

function captionAt(timeline: Timeline, t: number): State["caption"] {
  for (const c of timeline.captions) {
    if (t < c.from || t >= c.to) continue;
    const opacity = Math.min(
      ease((t - c.from) / CAPTION_FADE),
      ease((c.to - t) / CAPTION_FADE),
    );
    return { text: c.text, opacity };
  }
  return null;
}

/** Everything on screen at `t` seconds, without the closing fade. */
export function stateAt(timeline: Timeline, t: number): State {
  const screens = {} as Record<Device, ScreenState>;
  for (const device of DEVICES) screens[device] = screenAt(timeline, device, t);
  return { screens, caption: captionAt(timeline, t) };
}

/**
 * The frame at `t` seconds of the part of the timeline from `start` to `end` (the whole of it by
 * default). Over its last LOOP_FADE seconds the frame fades into the one at `start`, so it loops cleanly.
 */
export function frameAt(
  timeline: Timeline,
  t: number,
  start = 0,
  end = timeline.duration,
): Frame {
  const here = stateAt(timeline, t);
  const k = ease((t - (end - LOOP_FADE)) / LOOP_FADE);
  if (k <= 0) return [{ opacity: 1, state: here }];
  return [
    { opacity: 1, state: here },
    { opacity: k, state: stateAt(timeline, start) },
  ];
}

/** The times of each frame from `start` up to, not including, `end`, at `fps`: `end` is the first again. */
export function frameTimes(start: number, end: number, fps: number): number[] {
  const count = Math.round((end - start) * fps);
  return Array.from({ length: count }, (_, i) => start + i / fps);
}

/** WebVTT for the captions, so they exist as text beside the picture. */
export function captionsVtt(captions: Caption[], offset = 0): string {
  const stamp = (s: number) => {
    const ms = Math.round(Math.max(0, s - offset) * 1000);
    const pad = (n: number, w = 2) => String(n).padStart(w, "0");
    return `${pad(Math.floor(ms / 3_600_000))}:${pad(Math.floor(ms / 60_000) % 60)}:${pad(Math.floor(ms / 1000) % 60)}.${pad(ms % 1000, 3)}`;
  };
  return (
    [
      "WEBVTT",
      ...captions.map((c) => `${stamp(c.from)} --> ${stamp(c.to)}\n${c.text}`),
    ].join("\n\n") + "\n"
  );
}
