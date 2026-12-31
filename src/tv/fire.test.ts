// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dropsFrames, hasRoom, tendFire, type Fire } from "./fire";
import { FIRE_HTML } from "./fire-markup";

const $ = (id: string) => document.getElementById(id)!;
const has = (id: string, name: string) => $(id).classList.contains(name);

describe("the fire's rules", () => {
  it("allows a few missed frames, at whatever pace the TV draws", () => {
    const every = (ms: number, missEvery = Infinity) =>
      Array.from({ length: 90 }, (_, i) =>
        i % missEvery === missEvery - 1 ? ms * 2 : ms,
      );
    for (const pace of [16.7, 20, 33.4]) {
      expect(dropsFrames(every(pace))).toBe(false);
      expect(dropsFrames(every(pace, 15))).toBe(false);
      expect(dropsFrames(every(pace, 4))).toBe(true);
    }
    // Evenly spaced, but far too few.
    expect(dropsFrames(every(90))).toBe(true);
    expect(dropsFrames([])).toBe(false);
  });

  it("needs the bottom 16% of the screen clear", () => {
    expect(hasRoom(840, 1000)).toBe(true);
    expect(hasRoom(841, 1000)).toBe(false);
  });
});

describe("tending the fire", () => {
  /** Where the content of each column ends, on a screen 1000 tall. */
  let bottoms: { stage: number; side: number };
  let frameMs: number;
  let fire: Fire;

  beforeEach(() => {
    vi.useFakeTimers();
    bottoms = { stage: 700, side: 700 };
    frameMs = 16;
    let now = 0;
    vi.stubGlobal("innerHeight", 1000);
    vi.stubGlobal("requestAnimationFrame", (draw: FrameRequestCallback) =>
      setTimeout(() => draw((now += frameMs)), frameMs),
    );
    document.body.innerHTML = `${FIRE_HTML}<p id="stage">Song</p><p id="side">Queue</p><p id="empty"></p>`;
    for (const id of ["stage", "side"] as const)
      $(id).getBoundingClientRect = () =>
        ({ bottom: bottoms[id] }) as unknown as DOMRect;
    // Something empty takes no room, wherever it is.
    $("empty").getBoundingClientRect = () =>
      ({ bottom: 950 }) as unknown as DOMRect;
    fire = tendFire([$("stage")], [$("side"), $("empty")]);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("is only where there is room", () => {
    fire.fit();
    expect([has("fire-stage", "lit"), has("fire-side", "lit")]).toEqual([
      true,
      true,
    ]);
    bottoms.side = 900;
    fire.fit();
    expect([has("fire-stage", "lit"), has("fire-side", "lit")]).toEqual([
      true,
      false,
    ]);
    bottoms = { stage: 900, side: 700 };
    fire.fit();
    expect([has("fire-stage", "lit"), has("fire-side", "lit")]).toEqual([
      false,
      false,
    ]);
  });

  it("burns while a song plays, rests while paused, and lifts once as a song starts", () => {
    fire.tend("a");
    expect(has("fire", "burning") && has("fire", "lift")).toBe(true);
    const end = new Event("animationend");
    Object.assign(end, { animationName: "lift" });
    $("fire").dispatchEvent(end);
    fire.tend("a");
    expect(has("fire", "lift")).toBe(false);
    fire.tend(null);
    expect(has("fire", "burning")).toBe(false);
    fire.tend("b");
    expect(has("fire", "burning") && has("fire", "lift")).toBe(true);
  });

  it("goes still for good when frames drop twice running", async () => {
    fire.fit();
    fire.tend("a");
    frameMs = 90;
    // The first look: 8 s to settle, then 90 slow frames.
    await vi.advanceTimersByTimeAsync(8_000 + 91 * 90);
    expect(has("fire", "still")).toBe(false);
    await vi.advanceTimersByTimeAsync(5_000 + 92 * 90);
    expect(has("fire", "still")).toBe(true);
    frameMs = 16;
    fire.tend("b");
    await vi.advanceTimersByTimeAsync(300_000);
    expect(has("fire", "still")).toBe(true);
  });

  it("keeps moving after a single bad moment, and is not judged while it is out", async () => {
    fire.fit();
    fire.tend("a");
    frameMs = 90;
    await vi.advanceTimersByTimeAsync(8_000 + 91 * 90);
    frameMs = 16;
    await vi.advanceTimersByTimeAsync(120_000);
    expect(has("fire", "still")).toBe(false);
    bottoms.stage = 900;
    fire.fit();
    frameMs = 90;
    await vi.advanceTimersByTimeAsync(300_000);
    expect(has("fire", "still")).toBe(false);
  });
});
