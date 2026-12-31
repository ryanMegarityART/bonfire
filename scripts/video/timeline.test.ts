import { describe, expect, it } from "vitest";
import { HOW_IT_WORKS_STEPS } from "../../src/lib/how-it-works";
import { coverSvg, hashOf } from "./covers";
import { STORY } from "./story";
import {
  cameraAt,
  captionsVtt,
  checkTimeline,
  DIMMED,
  ENTER_SECONDS,
  fireAt,
  GLOW_SECONDS,
  frameTimes,
  LOOP_SECONDS,
  part,
  stateAt,
  TAP_BEFORE,
  UNLIT,
  type Shot,
  type Timeline,
} from "./timeline";

const shot = (s: Omit<Shot, "key" | "image"> & { image?: string }): Shot => ({
  key: `${s.device}${s.at}`,
  image: `${s.device}-${s.at}.png`,
  ...s,
});

const moves = [
  {
    label: "B",
    from: { x: 0, y: 0.6, w: 1, h: 0.1 },
    to: { x: 0, y: 0.4, w: 1, h: 0.1 },
  },
];

const timeline: Timeline = {
  duration: 12,
  shots: [
    shot({ device: "tv", at: 0 }),
    shot({ device: "tv", at: 5, enter: "reorder", moves, glow: [200, 100, 0] }),
    shot({ device: "host", at: 0 }),
    shot({ device: "host", at: 2, enter: "slide", tap: { x: 0.5, y: 0.8 } }),
    shot({ device: "guest", at: 0 }),
    shot({
      device: "guest",
      at: 4,
      image: "off.png",
      scan: "qr.png",
      enter: "dip",
    }),
    shot({ device: "guest", at: 6, enter: "rise" }),
    shot({ device: "guest", at: 8, enter: "scroll", scroll: 0.2 }),
  ],
  captions: [{ from: 0, to: 5, text: "First" }],
  focus: [
    { at: 0, device: "tv" },
    { at: 3, device: null },
  ],
  camera: [
    { at: 0, view: { device: null } },
    { at: 2, view: { device: "host", fill: 0.9 } },
    { at: 7, view: { device: "tv", point: { x: 0.7, y: 0.4 } }, seconds: 2 },
  ],
};

describe("stateAt", () => {
  it("brings each still in its own way, over the one before, never mixing the two", () => {
    const before = stateAt(timeline, 1).screens.host;
    expect(before).toMatchObject({ previous: null, progress: 1 });
    expect(before.current.image).toBe("host-0.png");
    const sliding = stateAt(timeline, 2 + ENTER_SECONDS.slide / 2).screens.host;
    expect(sliding.enter).toBe("slide");
    expect(sliding.progress).toBeCloseTo(0.5);
    expect(sliding.previous?.image).toBe("host-0.png");
    expect(sliding.current.image).toBe("host-2.png");
    const done = stateAt(timeline, 2 + ENTER_SECONDS.slide).screens.host;
    expect(done).toMatchObject({ previous: null, progress: 1 });
  });

  it("moves the rows of a reordered queue, and only while it reorders", () => {
    expect(stateAt(timeline, 5.3).screens.tv.moves).toEqual(moves);
    expect(stateAt(timeline, 7).screens.tv.moves).toEqual([]);
  });

  it("scrolls by the measured distance", () => {
    expect(stateAt(timeline, 8.1).screens.guest).toMatchObject({
      enter: "scroll",
      scroll: 0.2,
    });
  });

  it("taps before the still it leads to changes, and lifts after", () => {
    expect(
      stateAt(timeline, 2 - TAP_BEFORE - 0.01).screens.host.tap,
    ).toBeNull();
    expect(stateAt(timeline, 2 - 0.1).screens.host.tap).toMatchObject({
      x: 0.5,
      y: 0.8,
    });
    expect(stateAt(timeline, 3).screens.host.tap).toBeNull();
  });

  it("points the camera at a QR code, then opens the page it leads to", () => {
    const scanning = stateAt(timeline, 5).screens.guest.current;
    expect(scanning.scan?.image).toBe("qr.png");
    expect(scanning.scan!.progress).toBeGreaterThan(0);
    const opening = stateAt(timeline, 6.2).screens.guest;
    expect(opening.enter).toBe("rise");
    expect(opening.previous?.scan?.image).toBe("qr.png");
  });

  it("dims the screens the eye should not be on", () => {
    expect(stateAt(timeline, 1).screens.tv.brightness).toBe(1);
    expect(stateAt(timeline, 1).screens.guest.brightness).toBe(DIMMED);
    expect(stateAt(timeline, 5).screens.guest.brightness).toBe(1);
  });

  it("fades captions in and out", () => {
    expect(stateAt(timeline, 0).caption?.opacity).toBe(0);
    expect(stateAt(timeline, 2).caption).toEqual({ text: "First", opacity: 1 });
    expect(stateAt(timeline, 5)).toMatchObject({ caption: null });
  });

  it("lights the room with what plays on the TV, once it plays something", () => {
    expect(stateAt(timeline, 1).glow).toEqual({ colour: UNLIT, lit: 0 });
    expect(stateAt(timeline, 7).glow).toEqual({
      colour: [255, 128, 0],
      lit: 1,
    });
    // On the way, one colour turns into the other.
    const between = stateAt(timeline, 5 + GLOW_SECONDS / 2).glow;
    expect(between.lit).toBeCloseTo(0.5);
    expect(between.colour[1]).toBeGreaterThan(128);
    expect(between.colour[1]).toBeLessThan(140);
  });
});

describe("cameraAt", () => {
  it("moves calmly from one view to the next", () => {
    expect(cameraAt(timeline, 1)).toEqual({
      from: { device: null },
      to: { device: null },
      k: 1,
    });
    const moving = cameraAt(timeline, 2.5);
    expect(moving.to.device).toBe("host");
    expect(moving.k).toBeCloseTo(0.5);
    expect(cameraAt(timeline, 8).k).toBeCloseTo(0.5);
  });
});

describe("part", () => {
  it("returns to its first frame at the end, so it loops", () => {
    const whole = part(timeline, 0, timeline.duration);
    const end = whole.duration;
    expect(stateAt(whole, 0).screens).toEqual(stateAt(whole, end).screens);
    expect(cameraAt(whole, end).to).toEqual(cameraAt(whole, 0).to);
    expect(cameraAt(whole, end).k).toBe(1);
    // Already at rest on the last frame filmed.
    expect(cameraAt(whole, end - 1 / 30).k).toBe(1);
    // It goes back through black, not by mixing two screens.
    expect(stateAt(whole, end - LOOP_SECONDS + 0.1).screens.guest.enter).toBe(
      "dip",
    );
  });

  it("starts a short part from the stills shown at its start", () => {
    const short = part(timeline, 6.5, 11.5);
    expect(short.duration).toBe(5);
    expect(stateAt(short, 0).screens.guest.current.image).toBe("guest-6.png");
    expect(stateAt(short, 0).screens.tv.current.image).toBe("tv-5.png");
    expect(stateAt(short, 5).screens).toEqual(stateAt(short, 0).screens);
    expect(cameraAt(short, 5).to).toEqual(cameraAt(short, 0).to);
  });

  it("refuses to start, or turn back, while the camera is moving", () => {
    expect(() => part(timeline, 2.5, 9)).toThrow(/camera is still moving/);
    expect(() => part(timeline, 1, 8.5)).toThrow(/when the part turns back/);
  });

  it("films whole frames up to the end, without repeating the first", () => {
    const times = frameTimes(2, 30);
    expect(times).toHaveLength(60);
    expect(times.at(-1)).toBeCloseTo(2 - 1 / 30);
  });

  it("lets the firelight flicker, the same at both ends", () => {
    expect(fireAt(0, 7)).toBeCloseTo(fireAt(7, 7));
    expect(Math.abs(fireAt(0.9, 7) - fireAt(0, 7))).toBeGreaterThan(0.005);
  });
});

describe("the story", () => {
  const entries: [
    string,
    { device: Shot["device"]; at: number; enter?: Shot["enter"] },
  ][] = Object.entries(STORY.shots);
  const shots = entries.map(([key, s]) =>
    shot({
      ...s,
      image: `${key}.png`,
      ...(s.enter === "reorder" ? { moves } : {}),
    }),
  );
  const story: Timeline = {
    ...STORY,
    shots: shots.sort((a, b) => a.at - b.at),
  };

  it("is a 20 to 30 second video in the app's own four steps, with a 6 to 8 second loop", () => {
    expect(STORY.duration).toBeGreaterThanOrEqual(20);
    expect(STORY.duration).toBeLessThanOrEqual(30);
    expect(STORY.captions.map((c) => c.text)).toEqual([...HOW_IT_WORKS_STEPS]);
    const loop = STORY.loop.end - STORY.loop.start;
    expect(loop).toBeGreaterThanOrEqual(6);
    expect(loop).toBeLessThanOrEqual(8);
  });

  it("can be played, whole and as the loop", () => {
    expect(() => checkTimeline(story)).not.toThrow();
    expect(() => part(story, 0, STORY.duration)).not.toThrow();
    expect(() => part(story, STORY.loop.start, STORY.loop.end)).not.toThrow();
  });

  it("goes in close on the screen that matters at each step", () => {
    const on = (t: number) => cameraAt(story, t).to.device;
    expect(on(2)).toBe("host");
    expect(on(11.5)).toBe("guest");
    expect(on(15)).toBe("guest");
    expect(on(19.6)).toBe("tv");
    expect(on(24)).toBeNull();
  });

  it("refuses a timeline a screen of which has no first still", () => {
    expect(() =>
      checkTimeline({ ...timeline, shots: timeline.shots.slice(1) }),
    ).toThrow(/tv screen needs a still/);
  });
});

describe("captionsVtt", () => {
  it("writes the captions as WebVTT", () => {
    expect(captionsVtt([{ from: 1.5, to: 62.25, text: "Scan the TV" }])).toBe(
      "WEBVTT\n\n00:00:01.500 --> 00:01:02.250\nScan the TV\n",
    );
  });
});

describe("covers", () => {
  it("are stable per song, differ between songs, and hold no text", () => {
    expect(coverSvg("bfDemoSong1")).toBe(coverSvg("bfDemoSong1"));
    expect(hashOf("bfDemoSong1")).not.toBe(hashOf("bfDemoSong2"));
    expect(coverSvg("bfDemoSong1")).not.toMatch(/<text|<image|href=/);
  });
});
