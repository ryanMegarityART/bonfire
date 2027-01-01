// @vitest-environment jsdom
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PlayOnTv } from "./play-on-tv";
import { Scanner } from "./tv-scanner";

const detect = vi.fn<() => Promise<{ rawValue: string }[]>>();
const getUserMedia = vi.fn<() => Promise<MediaStream>>();

/** A camera's stream, and whether it was turned off. */
function fakeCamera() {
  const stop = vi.fn();
  return { stream: { getTracks: () => [{ stop }] } as never, stop };
}

beforeEach(() => {
  detect.mockReset().mockResolvedValue([]);
  getUserMedia.mockReset();
  vi.stubGlobal(
    "BarcodeDetector",
    class {
      static getSupportedFormats = () => Promise.resolve(["qr_code"]);
      detect = detect;
    },
  );
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: { getUserMedia },
  });
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  Reflect.deleteProperty(navigator, "mediaDevices");
});

const scanner = () => {
  const on = { onFound: vi.fn(), onClose: vi.fn() };
  return { ...on, ...render(<Scanner {...on} />) };
};

it("turns the camera off when it leaves the page, and looks no more", async () => {
  const camera = fakeCamera();
  getUserMedia.mockResolvedValue(camera.stream);
  const { unmount } = scanner();
  await waitFor(() => expect(detect).toHaveBeenCalled());
  expect(camera.stop).not.toHaveBeenCalled();

  vi.useFakeTimers();
  try {
    unmount();
    expect(camera.stop).toHaveBeenCalled();
    const looks = detect.mock.calls.length;
    await vi.advanceTimersByTimeAsync(2000);
    expect(detect).toHaveBeenCalledTimes(looks);
  } finally {
    vi.useRealTimers();
  }
});

it("turns off a camera that starts only after the view was closed", async () => {
  const camera = fakeCamera();
  const starting = Promise.withResolvers<MediaStream>();
  getUserMedia.mockReturnValue(starting.promise);
  const { unmount, onClose } = scanner();
  await waitFor(() => expect(getUserMedia).toHaveBeenCalled());
  unmount();
  await act(async () => starting.resolve(camera.stream));
  expect(camera.stop).toHaveBeenCalled();
  expect(detect).not.toHaveBeenCalled();
  expect(onClose).not.toHaveBeenCalled();
});

it("says nothing about a camera refused after the view was closed", async () => {
  const starting = Promise.withResolvers<MediaStream>();
  getUserMedia.mockReturnValue(starting.promise);
  const { unmount, onClose } = scanner();
  await waitFor(() => expect(getUserMedia).toHaveBeenCalled());
  unmount();
  await act(async () => starting.reject(new Error("denied")));
  expect(onClose).not.toHaveBeenCalled();
});

it("ignores a code read from a frame after the view was closed", async () => {
  getUserMedia.mockResolvedValue(fakeCamera().stream);
  const reading = Promise.withResolvers<{ rawValue: string }[]>();
  detect.mockReturnValue(reading.promise);
  const { unmount, onFound } = scanner();
  await waitFor(() => expect(detect).toHaveBeenCalled());
  unmount();
  await act(async () => reading.resolve([{ rawValue: "123456" }]));
  expect(onFound).not.toHaveBeenCalled();
});

it("asks about the TV it scanned, with the camera off", async () => {
  const camera = fakeCamera();
  getUserMedia.mockResolvedValue(camera.stream);
  // Not every code in view is a TV's.
  detect
    .mockResolvedValueOnce([{ rawValue: "https://example.com" }])
    .mockResolvedValue([{ rawValue: "123456" }]);
  render(<PlayOnTv code="ABCDEF" link={async () => null} />);
  fireEvent.click(await screen.findByRole("button", { name: /^Scan the TV/ }));
  expect(await screen.findByRole("alertdialog")).toHaveTextContent("123 456");
  expect(camera.stop).toHaveBeenCalled();
});

it("leads to typing the code when the camera is refused", async () => {
  getUserMedia.mockRejectedValue(new DOMException("no", "NotAllowedError"));
  render(<PlayOnTv code="ABCDEF" link={async () => null} />);
  fireEvent.click(await screen.findByRole("button", { name: /^Scan the TV/ }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Type the code on the TV instead.",
  );
  expect(screen.queryByRole("dialog")).toBeNull();

  fireEvent.change(screen.getByLabelText("Code on the TV"), {
    target: { value: "123456" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Play it there" }));
  expect(await screen.findByRole("alertdialog")).toHaveTextContent("123 456");
});
