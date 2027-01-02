import { describe, expect, it } from "vitest";
import { scannedTvCode, screenCodeIn, spacedScreenCode } from "./screen-code";

describe("TV codes", () => {
  it("reads typed and scanned codes", () => {
    expect(screenCodeIn("482193")).toBe("482193");
    expect(screenCodeIn(" 482 193 ")).toBe("482193");
    expect(screenCodeIn("482-193")).toBe("482193");
    expect(screenCodeIn("https://bonfire.test/link/482193")).toBe("482193");
    expect(screenCodeIn("https://bonfire.test/link/482193?x=1")).toBe("482193");
  });

  it("reads the key beside a scanned code", () => {
    const link = "https://bonfire.test/link/482193?via=tv";
    expect(scannedTvCode(`${link}&key=ab_-12`)).toEqual({
      code: "482193",
      key: "ab_-12",
    });
    expect(scannedTvCode(link)).toEqual({ code: "482193" });
    expect(scannedTvCode("https://bonfire.test/room/KTBMRW")).toBeNull();
  });

  it("rejects anything else", () => {
    for (const text of ["48219", "4821934", "abcdef", "", "/room/KTBMRW"])
      expect(screenCodeIn(text)).toBeNull();
  });

  it("spaces a code in two halves", () => {
    expect(spacedScreenCode("482193")).toBe("482 193");
  });
});
