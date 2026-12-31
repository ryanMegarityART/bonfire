/**
 * The how-to video's timeline: stills of the real screens placed in time, how each one arrives, where the
 * camera looks, and what each frame shows. Pure, so the flat video (stage.ts), the per-screen recordings
 * and the Blender scene all read it the same way.
 */

/** The three screens in the video: the TV, the host's phone and a friend's phone. */
export const DEVICES = ["tv", "host", "guest"] as const;
export type Device = (typeof DEVICES)[number];

/** A point on a screen, as fractions of its width and height (y down). */
export interface Point {
  x: number;
  y: number;
}

/** A box on a screen, as fractions of its width and height. */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * How a still replaces the one before, so two screens' words are never drawn over each other:
 *   cut      at once, as the app itself updates;
 *   slide    the new page comes in from the right (a link followed);
 *   rise     the new page comes up from the bottom (a page opened from the camera);
 *   wipe     the new picture is uncovered from left to right;
 *   dip      the old one darkens to black, then the new one brightens;
 *   scroll   the page moves up by `scroll` (a fraction of the screen's height);
 *   reorder  the rows in `moves` travel from where they were to where they are now.
 */
export type Enter =
  "cut" | "slide" | "rise" | "wipe" | "dip" | "scroll" | "reorder";

/** How long each way of arriving takes, in seconds. */
export const ENTER_SECONDS: Record<Enter, number> = {
  cut: 0,
  slide: 0.45,
  rise: 0.5,
  wipe: 0.6,
  dip: 0.5,
  scroll: 0.5,
  reorder: 0.9,
};

/** A row that moves when the queue reorders: its box before, and its box in the new still. */
export interface Move {
  label: string;
  from: Rect;
  to: Rect;
}

/** A still of one screen, shown from `at` seconds until the next still of that screen. */
export interface Shot {
  /** The story's name for this still (story.ts). */
  key: string;
  device: Device;
  at: number;
  /** File name of the still, relative to the capture folder. */
  image: string;
  enter?: Enter;
  /** For "scroll": how far the page moves up, as a fraction of the screen's height. */
  scroll?: number;
  /** For "reorder": the rows that move. */
  moves?: Move[];
  /** A finger taps here just before this still appears: the tap that led to it. */
  tap?: Point;
  /** The phone's camera points at this image (a QR code on the TV) instead of showing the still. */
  scan?: string;
  /** The colour of what plays on the TV in this still (TV stills only), for the light it casts. */
  glow?: [number, number, number] | null;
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

/**
 * Where the camera looks: at `point` on a device's screen, close enough that the screen's height fills
 * `fill` of the picture under the caption. Device null: the whole stage, as laid out.
 */
export interface View {
  device: Device | null;
  point?: Point;
  fill?: number;
}

/** From `at`, the camera moves to `view` over `seconds`. */
export interface CameraKey {
  at: number;
  view: View;
  seconds?: number;
}

export interface Timeline {
  /** Seconds; the frame at `duration` equals the first, so the video loops. */
  duration: number;
  shots: Shot[];
  captions: Caption[];
  focus: Focus[];
  camera: CameraKey[];
}

/** How long a caption takes to fade in or out. */
export const CAPTION_FADE = 0.35;
/** How long the end takes to return to the start, so the loop has no jump. */
export const LOOP_SECONDS = 0.8;
/** The camera is back this long before a part ends. */
export const SETTLE = 0.15;

/** The TV's light eases from one picture's colour to the next over this long. */
export const GLOW_SECONDS = 0.8;
/** The colour of the light before the TV plays anything: the fire's. */
export const UNLIT: [number, number, number] = [255, 140, 80];

/** A camera move, unless its key says otherwise. */
export const CAMERA_SECONDS = 1.0;
/** A tap: the finger lands this long before the still changes, and lifts after it. */
export const TAP_BEFORE = 0.45;
export const TAP_AFTER = 0.3;
/** Brightness of a screen the eye should not be on. */
export const DIMMED = 0.6;
/** A camera aimed at a QR code moves in over this long. */
export const SCAN_LENGTH = 1.4;

/** One still as drawn: the picture, or the camera view of a QR code. */
export interface Layer {
  image: string;
  scan: { image: string; progress: number } | null;
}

export interface Tap extends Point {
  /** 0 as the finger lands, 1 once it has lifted. */
  progress: number;
}

export interface ScreenState {
  /** The still on screen; while `progress` < 1 it is arriving over `previous` the way `enter` says. */
  current: Layer;
  previous: Layer | null;
  enter: Enter;
  /** 0 to 1, eased. */
  progress: number;
  scroll: number;
  moves: Move[];
  tap: Tap | null;
  /** 1 for the screen the eye should be on, DIMMED for the others. */
  brightness: number;
}

/** The camera, as two views and how far it is from the first to the second (eased). */
export interface CameraState {
  from: View;
  to: View;
  k: number;
}

export interface State {
  screens: Record<Device, ScreenState>;
  caption: { text: string; opacity: number } | null;
  camera: CameraState;
  /** The colour the TV casts, already eased between stills; null: only the fire. */
  /** The light the TV casts: its colour (full brightness) and how lit it is, 0 before anything plays. */
  glow: { colour: [number, number, number]; lit: number };
  /** The firelight's strength, about 1, flickering slowly and looping with the video. */
  fire: number;
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
/** Eases in and out, for movement that should feel calm. */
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
  for (const s of timeline.shots) {
    if (s.at > timeline.duration - LOOP_SECONDS)
      throw new Error(`A still at ${s.at}s is inside the closing return.`);
    if (s.enter === "reorder" && !s.moves?.length)
      throw new Error(`The still ${s.key} reorders but has no moves.`);
  }
  if (timeline.camera[0]?.at !== 0)
    throw new Error("The camera needs a view at 0 seconds.");
}

/**
 * The timeline as played from `start` to `end`: the stills shown at `start` begin it, and over the last
 * LOOP_SECONDS every screen dips back to them and the camera returns to where it was, so it loops.
 * Times are shifted so the part starts at 0.
 */
export function part(timeline: Timeline, start: number, end: number): Timeline {
  const length = end - start;
  const back = length - LOOP_SECONDS;
  const shots: Shot[] = [];
  for (const device of DEVICES) {
    const all = timeline.shots.filter((s) => s.device === device);
    let first = all[0];
    for (const s of all) if (s.at <= start) first = s;
    shots.push({ ...first, at: 0, enter: "cut", tap: undefined });
    for (const s of all)
      if (s.at > start && s.at - start < back)
        shots.push({ ...s, at: s.at - start });
    const last = shots.filter((s) => s.device === device).at(-1)!;
    if (last.image !== first.image || last.scan !== first.scan)
      shots.push({
        ...first,
        key: `${first.key}-again`,
        at: back,
        enter: "dip",
        tap: undefined,
      });
  }
  const still = cameraAt(timeline, start);
  if (still.k < 1)
    throw new Error(`The camera is still moving at ${start}s: start there.`);
  const camera: CameraKey[] = [
    { at: 0, view: still.to },
    ...timeline.camera
      .filter((k) => k.at > start && k.at - start < back)
      .map((k) => ({ ...k, at: k.at - start })),
    // Back a few frames early, so the last frame is at rest where the first one is.
    { at: back, view: still.to, seconds: LOOP_SECONDS - SETTLE },
  ];
  const lastMove = camera.at(-2)!;
  if (lastMove.at + (lastMove.seconds ?? CAMERA_SECONDS) > back + 1e-9)
    throw new Error(
      `The camera is still moving at ${start + back}s, when the part turns back: end it sooner or later.`,
    );
  let focusStart: Focus = { at: 0, device: null };
  for (const f of timeline.focus)
    if (f.at <= start) focusStart = { ...f, at: 0 };
  const focus = [
    focusStart,
    ...timeline.focus
      .filter((f) => f.at > start && f.at - start < back)
      .map((f) => ({ ...f, at: f.at - start })),
    { ...focusStart, at: back },
  ];
  const captions = timeline.captions
    .filter((c) => c.to > start && c.from < end)
    .map((c) => ({
      ...c,
      from: Math.max(0, c.from - start),
      to: Math.min(back + LOOP_SECONDS / 2, c.to - start),
    }));
  return { duration: length, shots, captions, focus, camera };
}

function layerOf(shot: Shot, t: number): Layer {
  return {
    image: shot.image,
    scan: shot.scan
      ? { image: shot.scan, progress: clamp01((t - shot.at) / SCAN_LENGTH) }
      : null,
  };
}

function screenAt(timeline: Timeline, device: Device, t: number): ScreenState {
  const shots = timeline.shots.filter((s) => s.device === device);
  let index = 0;
  for (let i = 0; i < shots.length; i++) if (shots[i].at <= t) index = i;
  const shot = shots[index];
  const enter = index > 0 ? (shot.enter ?? "cut") : "cut";
  const seconds = ENTER_SECONDS[enter];
  const progress = seconds ? ease((t - shot.at) / seconds) : 1;
  const previous = index > 0 && progress < 1 ? shots[index - 1] : null;

  // A tap belongs to the still it leads to, so it starts before that still does.
  let tap: Tap | null = null;
  for (const s of shots) {
    if (!s.tap) continue;
    const p = (t - (s.at - TAP_BEFORE)) / (TAP_BEFORE + TAP_AFTER);
    if (p >= 0 && p <= 1) tap = { ...s.tap, progress: p };
  }

  return {
    current: layerOf(shot, t),
    previous: previous ? layerOf(previous, t) : null,
    enter: previous ? enter : "cut",
    progress: previous ? progress : 1,
    scroll: shot.scroll ?? 0,
    moves: previous && enter === "reorder" ? (shot.moves ?? []) : [],
    tap,
    brightness: brightnessAt(timeline, device, t),
  };
}

function brightnessAt(timeline: Timeline, device: Device, t: number): number {
  const level = (focus: Focus | undefined) =>
    !focus || focus.device === null || focus.device === device ? 1 : DIMMED;
  let index = -1;
  for (let i = 0; i < timeline.focus.length; i++)
    if (timeline.focus[i].at <= t) index = i;
  const now = level(timeline.focus[index]);
  if (index < 1) return now;
  const before = level(timeline.focus[index - 1]);
  const k = ease((t - timeline.focus[index].at) / 0.5);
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

/** Where the camera is at `t`: moving from the view before the latest key to that key's view. */
export function cameraAt(timeline: Timeline, t: number): CameraState {
  const keys = timeline.camera;
  let index = 0;
  for (let i = 0; i < keys.length; i++) if (keys[i].at <= t) index = i;
  const key = keys[index];
  const from = index > 0 ? keys[index - 1].view : key.view;
  const k =
    index > 0 ? ease((t - key.at) / (key.seconds ?? CAMERA_SECONDS)) : 1;
  return { from, to: key.view, k };
}

function glowAt(timeline: Timeline, t: number): State["glow"] {
  const shots = timeline.shots.filter((s) => s.device === "tv");
  let index = 0;
  for (let i = 0; i < shots.length; i++) if (shots[i].at <= t) index = i;
  const now = shots[index].glow ?? null;
  const before = index > 0 ? (shots[index - 1].glow ?? null) : now;
  const k = ease((t - shots[index].at) / GLOW_SECONDS);
  // As light, a colour's hue matters, not how bright the picture was: scale each to full brightness.
  const hue = (c: [number, number, number] | null) => {
    const [r, g, b] = c ?? UNLIT;
    const peak = Math.max(r, g, b, 1);
    return [r, g, b].map((v) => (v / peak) * 255);
  };
  const [a, b] = [hue(before), hue(now)];
  return {
    colour: [0, 1, 2].map((i) => Math.round(a[i] + (b[i] - a[i]) * k)) as [
      number,
      number,
      number,
    ],
    lit: (before ? 1 : 0) + ((now ? 1 : 0) - (before ? 1 : 0)) * k,
  };
}

/** The firelight: slow, uneven, and the same at the start and the end of `length` seconds. */
export function fireAt(t: number, length: number): number {
  const p = (2 * Math.PI * t) / length;
  return (
    1 +
    0.06 * Math.sin(3 * p) +
    0.04 * Math.sin(7 * p + 1.3) +
    0.025 * Math.sin(13 * p + 0.4)
  );
}

/** Everything on screen at `t` seconds. */
export function stateAt(timeline: Timeline, t: number): State {
  const screens = {} as Record<Device, ScreenState>;
  for (const device of DEVICES) screens[device] = screenAt(timeline, device, t);
  return {
    screens,
    caption: captionAt(timeline, t),
    camera: cameraAt(timeline, t),
    glow: glowAt(timeline, t),
    fire: fireAt(t, timeline.duration),
  };
}

/** The times of each frame up to, not including, `length`, at `fps`: `length` is the first again. */
export function frameTimes(length: number, fps: number): number[] {
  const count = Math.round(length * fps);
  return Array.from({ length: count }, (_, i) => i / fps);
}

/** WebVTT for the captions, so they exist as text beside the picture. */
export function captionsVtt(captions: Caption[]): string {
  const stamp = (s: number) => {
    const ms = Math.round(Math.max(0, s) * 1000);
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
