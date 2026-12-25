import { describe, expect, it } from "vitest";
import { normalizeRoomCode } from "./room-code";

describe("normalizeRoomCode", () => {
  it("accepts a code typed in any case", () => {
    expect(normalizeRoomCode("ktbmrw")).toBe("KTBMRW");
  });

  it("accepts a pasted code with a space or dash in it", () => {
    expect(normalizeRoomCode("KTB MRW")).toBe("KTBMRW");
    expect(normalizeRoomCode("ktb-mrw")).toBe("KTBMRW");
    expect(normalizeRoomCode("  ktb - mrw  ")).toBe("KTBMRW");
  });

  it("rejects text that cannot be a code", () => {
    expect(normalizeRoomCode("KTB")).toBeNull();
    expect(normalizeRoomCode("KTBMRWX")).toBeNull();
    expect(normalizeRoomCode("KTBARW")).toBeNull();
    expect(normalizeRoomCode("")).toBeNull();
  });
});
