import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  FAILURES_BEFORE_PAUSE,
  NEEDS_TAP_AFTER_MS,
  PAUSE_SETTLE_MS,
  PlaybackController,
  UNPLAYABLE_PAUSE_MS,
  type PlaybackStatus,
  type PlaybackView,
} from "./playback";
import type { PlayerEvents } from "./player";

const song = (id: string, paused = false): PlaybackView => ({
  current: { id, track: { id: `track-${id}` } },
  paused,
});

function setup(resumeAt = 0) {
  let events!: PlayerEvents;
  const player = {
    load: vi.fn(),
    play: vi.fn(),
    pause: vi.fn(),
    stop: vi.fn(),
    setVolume: vi.fn(),
    destroy: vi.fn(),
    position: () => ({ seconds: 60, duration: 200 }),
  };
  const statuses: PlaybackStatus["kind"][] = [];
  const deps = {
    createPlayer: (e: PlayerEvents) => {
      events = e;
      return player;
    },
    positions: { read: vi.fn(() => resumeAt), write: vi.fn() },
    advance: vi.fn(async () => true),
    setPaused: vi.fn(),
    onStatus: (s: PlaybackStatus) => statuses.push(s.kind),
  };
  const controller = new PlaybackController(deps);
  return { controller, player, deps, statuses, events };
}

describe("PlaybackController", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("loads each new song once, and stops when there is none", () => {
    const { controller, player } = setup();
    controller.sync(song("a"));
    controller.sync(song("a"));
    expect(player.load).toHaveBeenCalledExactlyOnceWith("track-a", 0, true);
    controller.sync(song("b"));
    expect(player.load).toHaveBeenLastCalledWith("track-b", 0, true);
    controller.sync({ current: null, paused: false });
    expect(player.stop).toHaveBeenCalledOnce();
  });

  it("carries on from the remembered position after a reload, paused if it was", () => {
    const { controller, player, deps } = setup(75);
    controller.sync(song("a", true));
    expect(deps.positions.read).toHaveBeenCalledWith("a");
    expect(player.load).toHaveBeenCalledWith("track-a", 75, false);
  });

  it("reports one end once, even when the player says it twice", async () => {
    const { controller, deps, events } = setup();
    controller.sync(song("a"));
    events.playing();
    events.ended();
    events.ended();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(deps.advance).toHaveBeenCalledExactlyOnceWith("a", "ended");
  });

  it("repeats the report until the server hears it", async () => {
    const { controller, deps, events } = setup();
    deps.advance
      .mockResolvedValueOnce(false)
      .mockRejectedValueOnce(new Error("offline"));
    controller.sync(song("a"));
    events.playing();
    events.ended();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(deps.advance).toHaveBeenCalledTimes(3);
  });

  it("stops repeating once the party has moved on", async () => {
    const { controller, deps, events } = setup();
    deps.advance.mockResolvedValue(false);
    controller.sync(song("a"));
    events.playing();
    events.ended();
    await vi.advanceTimersByTimeAsync(0);
    controller.sync(song("b"));
    await vi.advanceTimersByTimeAsync(60_000);
    expect(deps.advance).toHaveBeenCalledTimes(1);
  });

  it("ignores an end that arrives just after loading the next song", async () => {
    const { controller, deps, events } = setup();
    controller.sync(song("a"));
    events.playing();
    controller.sync(song("b"));
    events.ended();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(deps.advance).not.toHaveBeenCalled();
  });

  it("says a song is unplayable, then moves on", async () => {
    const { controller, deps, events, statuses } = setup();
    controller.sync(song("a"));
    events.unplayable();
    expect(statuses.at(-1)).toBe("unplayable");
    await vi.advanceTimersByTimeAsync(UNPLAYABLE_PAUSE_MS);
    expect(deps.advance).toHaveBeenCalledExactlyOnceWith("a", "unplayable");
  });

  it("pauses and keeps the songs when they keep failing, instead of burning the queue", async () => {
    const { controller, deps, events, statuses, player } = setup();
    for (const id of ["a", "b"]) {
      controller.sync(song(id));
      events.unplayable();
      await vi.advanceTimersByTimeAsync(UNPLAYABLE_PAUSE_MS);
    }
    controller.sync(song("c"));
    events.unplayable();
    events.unplayable();
    await vi.advanceTimersByTimeAsync(120_000);
    expect(FAILURES_BEFORE_PAUSE).toBe(3);
    expect(deps.advance).toHaveBeenCalledTimes(2);
    expect(statuses.at(-1)).toBe("failing");
    expect(deps.setPaused).toHaveBeenCalledExactlyOnceWith(true, "failing");

    // The server pauses the party; the host resumes: the song is tried again.
    controller.sync(song("c", true));
    controller.sync(song("c"));
    expect(player.load).toHaveBeenLastCalledWith("track-c", 0, true);
    expect(player.load).toHaveBeenCalledTimes(4);
    // Failing again stops again, still without skipping it.
    events.unplayable();
    await vi.advanceTimersByTimeAsync(120_000);
    expect(deps.advance).toHaveBeenCalledTimes(2);
    expect(deps.setPaused).toHaveBeenLastCalledWith(true, "failing");
  });

  it("counts failures in a row only: a song that plays starts the count again", async () => {
    const { controller, deps, events } = setup();
    for (const id of ["a", "b", "c", "d"]) {
      controller.sync(song(id));
      if (id === "c") {
        events.playing();
        events.ended();
      } else events.unplayable();
      await vi.advanceTimersByTimeAsync(UNPLAYABLE_PAUSE_MS);
    }
    expect(deps.advance).toHaveBeenCalledTimes(4);
    expect(deps.setPaused).not.toHaveBeenCalled();
  });

  it("offers a tap when no sound comes, and never skips because of it", async () => {
    const { controller, player, deps, statuses } = setup();
    controller.sync(song("a"));
    await vi.advanceTimersByTimeAsync(NEEDS_TAP_AFTER_MS);
    expect(statuses.at(-1)).toBe("needs-tap");
    await vi.advanceTimersByTimeAsync(120_000);
    expect(deps.advance).not.toHaveBeenCalled();
    controller.resume();
    expect(player.play).toHaveBeenCalledOnce();
  });

  it("follows the party's pause, and passes on a pause made in the player", async () => {
    const { controller, player, deps, events } = setup();
    controller.sync(song("a"));
    events.playing();
    controller.sync(song("a", true));
    expect(player.pause).toHaveBeenCalledOnce();
    events.paused();
    await vi.advanceTimersByTimeAsync(PAUSE_SETTLE_MS);
    expect(deps.setPaused).not.toHaveBeenCalled();

    events.playing();
    expect(deps.setPaused).toHaveBeenLastCalledWith(false);
    events.paused();
    await vi.advanceTimersByTimeAsync(PAUSE_SETTLE_MS);
    expect(deps.setPaused).toHaveBeenLastCalledWith(true);
  });

  it("does not take seeking, or the pause before an end, for a pause", async () => {
    const { controller, deps, events } = setup();
    controller.sync(song("a"));
    events.playing();
    events.paused();
    events.playing();
    events.paused();
    events.ended();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(deps.setPaused).not.toHaveBeenCalled();
  });

  it("does not pause the party from a tab the browser kept silent", async () => {
    const { controller, deps, events } = setup();
    controller.sync(song("a"));
    events.blocked();
    events.paused();
    await vi.advanceTimersByTimeAsync(PAUSE_SETTLE_MS);
    expect(deps.setPaused).not.toHaveBeenCalled();
  });

  it("goes quiet when destroyed", async () => {
    const { controller, player, deps, events } = setup();
    controller.sync(song("a"));
    events.playing();
    controller.destroy();
    events.ended();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(player.destroy).toHaveBeenCalledOnce();
    expect(deps.advance).not.toHaveBeenCalled();
    expect(deps.positions.write).toHaveBeenCalledWith("a", {
      seconds: 60,
      duration: 200,
    });
  });

  it("follows the party's volume, and leaves the player's own when there is none", () => {
    const { controller, player } = setup();
    controller.sync(song("a"));
    expect(player.setVolume).not.toHaveBeenCalled();
    controller.sync({ ...song("a"), volume: 40 });
    controller.sync({ ...song("a"), volume: 40 });
    expect(player.setVolume).toHaveBeenCalledExactlyOnceWith(40);
    controller.sync({ ...song("b"), volume: 70 });
    expect(player.setVolume).toHaveBeenLastCalledWith(70);
  });

  it("knows where the song is only once it has been heard", () => {
    const { controller, events } = setup();
    expect(controller.position()).toBeNull();
    controller.sync(song("a"));
    expect(controller.position()).toBeNull();
    events.playing();
    expect(controller.position()).toEqual({
      itemId: "a",
      seconds: 60,
      duration: 200,
    });
  });
});
