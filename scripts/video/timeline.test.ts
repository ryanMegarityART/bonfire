import { describe, expect, it } from "vitest";
import { coverSvg, hashOf } from "./covers";
import { STORY } from "./story";
import {
  captionsVtt,
  checkTimeline,
  DIMMED,
  FADE,
  frameAt,
  frameTimes,
  LOOP_FADE,
  stateAt,
  TAP_BEFORE,
  type Shot,
  type Timeline,
} from "./timeline";

const shot = (s: Omit<Shot, "key" | "image"> & { image?: string }): Shot => ({
  key: `${s.device}${s.at}`,
  image: `${s.device}-${s.at}.png`,
  ...s,
});

const timeline: Timeline = {
  duration: 10,
  shots: [
    shot({ device: "tv", at: 0 }),
    shot({ device: "host", at: 0 }),
    shot({ device: "guest", at: 0 }),
    shot({ device: "host", at: 2, tap: { x: 0.5, y: 0.8 } }),
    shot({ device: "guest", at: 4, image: "off.png", scan: "qr.png" }),
    shot({ device: "guest", at: 6 }),
  ],
  captions: [{ from: 0, to: 5, text: "First" }],
  focus: [
    { at: 0, device: "tv" },
    { at: 3, device: null },
  ],
};

describe("stateAt", () => {
  it("shows each screen's latest still, and fades from the one before", () => {
    expect(stateAt(timeline, 1).screens.host.layers).toEqual([
      { image: "host-0.png", opacity: 1 },
    ]);
    const mid = stateAt(timeline, 2 + FADE / 2).screens.host.layers;
    expect(mid.map((l) => l.image)).toEqual(["host-0.png", "host-2.png"]);
    expect(mid[1].opacity).toBeCloseTo(0.5);
    expect(stateAt(timeline, 2 + FADE).screens.host.layers).toEqual([
      { image: "host-2.png", opacity: 1 },
    ]);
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

  it("points the camera at a QR code, then fades into the page it opens", () => {
    const scanning = stateAt(timeline, 5).screens.guest.scan;
    expect(scanning).toMatchObject({ image: "qr.png", opacity: 1 });
    expect(scanning!.progress).toBeGreaterThan(0);
    expect(
      stateAt(timeline, 6 + FADE / 2).screens.guest.scan?.opacity,
    ).toBeCloseTo(0.5);
    expect(stateAt(timeline, 7).screens.guest.scan).toBeNull();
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
});

describe("frameAt", () => {
  it("fades the end into the start, so the last frame matches the first", () => {
    expect(frameAt(timeline, 5)).toHaveLength(1);
    const last = frameAt(timeline, timeline.duration);
    expect(last[1]).toEqual({ opacity: 1, state: stateAt(timeline, 0) });
    const part = frameAt(timeline, 7, 2, 7);
    expect(part[1].state).toEqual(stateAt(timeline, 2));
    expect(frameAt(timeline, 7 - LOOP_FADE - 0.01, 2, 7)).toHaveLength(1);
  });

  it("films whole frames up to the end, without repeating the first", () => {
    const times = frameTimes(0, 2, 30);
    expect(times).toHaveLength(60);
    expect(times[0]).toBe(0);
    expect(times.at(-1)).toBeCloseTo(2 - 1 / 30);
  });
});

describe("the story", () => {
  it("is a 20 to 30 second video in three or four captions, with a 6 to 8 second loop", () => {
    expect(STORY.duration).toBeGreaterThanOrEqual(20);
    expect(STORY.duration).toBeLessThanOrEqual(30);
    expect(STORY.captions.length).toBeGreaterThanOrEqual(3);
    expect(STORY.captions.length).toBeLessThanOrEqual(4);
    for (const c of STORY.captions)
      expect(c.text.split(" ").length).toBeLessThanOrEqual(7);
    const loop = STORY.loop.end - STORY.loop.start;
    expect(loop).toBeGreaterThanOrEqual(6);
    expect(loop).toBeLessThanOrEqual(8);
  });

  it("can be played: every screen starts at 0 and nothing changes in the closing fade", () => {
    const shots = Object.entries(STORY.shots).map(([key, s]) =>
      shot({ ...s, image: `${key}.png` }),
    );
    expect(() =>
      checkTimeline({ ...STORY, shots: shots.sort((a, b) => a.at - b.at) }),
    ).not.toThrow();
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
