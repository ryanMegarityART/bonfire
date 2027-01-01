// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import { useMedia } from "./use-media";

afterEach(() => vi.unstubAllGlobals());

/** A screen whose every query matches or not as told. */
function fakeScreen(matches: boolean) {
  const list = Object.assign(new EventTarget(), { matches });
  const matchMedia = vi.fn(() => list);
  vi.stubGlobal("matchMedia", matchMedia);
  return {
    matchMedia,
    removed: vi.spyOn(list, "removeEventListener"),
    change(next: boolean) {
      list.matches = next;
      list.dispatchEvent(new Event("change"));
    },
  };
}

it("follows the screen as it changes, and stops listening when unmounted", () => {
  const device = fakeScreen(false);
  const { result, unmount } = renderHook(() => useMedia("(min-width: 64rem)"));
  expect(device.matchMedia).toHaveBeenCalledWith("(min-width: 64rem)");
  expect(result.current).toBe(false);
  act(() => device.change(true));
  expect(result.current).toBe(true);
  unmount();
  expect(device.removed).toHaveBeenCalledWith("change", expect.any(Function));
});

it("uses the given value on the server, where there is no screen", () => {
  const Probe = ({ value }: { value?: boolean }) =>
    String(useMedia("(min-width: 64rem)", value));
  expect(renderToString(<Probe />)).toBe("false");
  expect(renderToString(<Probe value />)).toBe("true");
});
