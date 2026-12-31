import { describe, expect, it } from "vitest";
import { guests, isOk, nextFocus, spacedScreenCode, spelled } from "./format";

describe("TV helpers", () => {
  it("splits a screen code in two and spells a party code", () => {
    expect(spacedScreenCode("482193")).toBe("482 193");
    expect(spacedScreenCode("")).toBe("");
    expect(spelled("KTB")).toBe("K T B");
    expect(guests(1)).toBe("1 guest");
    expect(guests(0)).toBe("0 guests");
  });

  it("moves focus with the remote's arrows, stopping at the ends", () => {
    expect(nextFocus("ArrowDown", -1, 3)).toBe(0);
    expect(nextFocus("ArrowUp", -1, 3)).toBe(2);
    expect(nextFocus("ArrowRight", 0, 3)).toBe(1);
    expect(nextFocus("Down", 2, 3)).toBe(2);
    expect(nextFocus("ArrowLeft", 0, 3)).toBe(0);
    expect(nextFocus("Enter", 0, 3)).toBeNull();
    expect(nextFocus("ArrowDown", -1, 0)).toBeNull();
  });

  it("knows OK from the remote, a keyboard's Enter, or an old browser's key code", () => {
    expect(isOk("Enter", 13)).toBe(true);
    expect(isOk("Unidentified", 13)).toBe(true);
    expect(isOk("a", 65)).toBe(false);
  });
});
