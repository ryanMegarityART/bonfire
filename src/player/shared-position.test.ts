import { describe, expect, it, vi } from "vitest";
import { REPORT_EVERY_MS, sharedPositions } from "./position";

function setup(server: { itemId: string; seconds: number } | null = null) {
  let clock = 0;
  const local = { read: vi.fn(() => 12), write: vi.fn() };
  const report = vi.fn();
  const positions = sharedPositions(
    local,
    () => server,
    report,
    () => clock,
  );
  return {
    positions,
    local,
    report,
    tick: (ms: number) => (clock += ms),
  };
}

describe("sharedPositions", () => {
  it("carries on from the later of the server's position and this browser's", () => {
    const { positions } = setup({ itemId: "a", seconds: 90 });
    expect(positions.read("a")).toBe(90);
    expect(positions.read("b")).toBe(12);
    // An old view of the party says 5 seconds; this browser has heard more since.
    expect(setup({ itemId: "a", seconds: 5 }).positions.read("a")).toBe(12);
  });

  it("reports a playing song every so often, and a jump, pause or new song at once", () => {
    const { positions, report, local, tick } = setup();
    const at = (s: number) => ({ seconds: s, duration: 300 });
    positions.write("a", at(20));
    expect(report).toHaveBeenLastCalledWith("a", 20, 300);
    tick(3_000);
    positions.write("a", at(23));
    expect(report).toHaveBeenCalledTimes(1);
    expect(local.write).toHaveBeenCalledTimes(2);
    tick(REPORT_EVERY_MS);
    positions.write("a", at(33));
    expect(report).toHaveBeenLastCalledWith("a", 33, 300);
    // Seeking ahead.
    tick(3_000);
    positions.write("a", at(120));
    expect(report).toHaveBeenLastCalledWith("a", 120, 300);
    // Paused: one report, then quiet while it stays put.
    tick(3_000);
    positions.write("a", at(121));
    tick(3_000);
    positions.write("a", at(121));
    expect(report).toHaveBeenCalledTimes(4);
    tick(60_000);
    positions.write("a", at(121));
    expect(report).toHaveBeenCalledTimes(4);
    positions.write("b", at(15));
    expect(report).toHaveBeenLastCalledWith("b", 15, 300);
  });
});
