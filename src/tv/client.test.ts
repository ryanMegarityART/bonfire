// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { RoomView } from "@/server/service";
import type { ScreenState } from "./api";

const api = vi.hoisted(() => ({
  pair: vi.fn<() => Promise<ScreenState>>(),
  pairing: vi.fn<() => Promise<ScreenState>>(),
  view: vi.fn<(code: string, since?: number) => Promise<RoomView | null>>(),
  player: vi.fn<(code: string, command: unknown) => Promise<void>>(),
}));

vi.mock("./api", async (original) => ({
  ...(await original<typeof import("./api")>()),
  tvApi: api,
}));
vi.mock("@/player/youtube-player", () => ({
  loadYouTubeApi: () => new Promise(() => {}),
  youTubePlayerIn: () => () => ({
    load() {},
    play() {},
    pause() {},
    stop() {},
    setVolume() {},
    position: () => null,
    destroy() {},
  }),
}));

const { tvPage } = await import("./page");
const { start } = await import("./client");

const waiting = (code: string): ScreenState => ({
  state: "waiting",
  code,
  key: "abcDEF123_-45678",
  expiresAt: Date.now() + 600_000,
});

const party = {
  code: "KTBMRW",
  version: 1,
  isHost: false,
  isPlayer: true,
  onScreen: true,
  volume: 100,
  you: null,
  guests: 0,
  guestList: null,
  started: false,
  paused: false,
  pauseReason: null,
  current: null,
  queue: [],
  notice: null,
  canSearch: false,
  position: null,
  screenLost: false,
} satisfies RoomView;

const $ = (id: string) => document.getElementById(id)!;
const visible = (id: string) => !$(id).closest("[hidden]");
const ok = () =>
  document.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Enter", keyCode: 13 }),
  );

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  for (const fn of Object.values(api)) fn.mockReset();
  api.pairing.mockResolvedValue(waiting("482193"));
  api.pair.mockResolvedValue(waiting("555111"));
  api.player.mockResolvedValue(undefined);
  api.view.mockResolvedValue(party);
  const html = tvPage();
  document.body.innerHTML = html.slice(
    html.indexOf("<body>") + 6,
    html.indexOf("<script>"),
  );
});

afterEach(() => {
  vi.useRealTimers();
});

it("asks less often after a few minutes, and stops after an hour until OK", async () => {
  start();
  await vi.advanceTimersByTimeAsync(0);
  expect($("pair-code").textContent).toBe("482 193");
  expect($("pair-qr").getAttribute("src")).toContain(
    encodeURIComponent("/link/482193?via=tv&key=abcDEF123_-45678"),
  );
  await vi.advanceTimersByTimeAsync(60_000);
  const firstMinute = api.pairing.mock.calls.length;
  expect(firstMinute).toBeGreaterThanOrEqual(25);

  await vi.advanceTimersByTimeAsync(5 * 60_000);
  const before = api.pairing.mock.calls.length;
  await vi.advanceTimersByTimeAsync(60_000);
  expect(api.pairing.mock.calls.length - before).toBeLessThanOrEqual(6);

  await vi.advanceTimersByTimeAsync(60 * 60_000);
  expect(visible("wake-button")).toBe(true);
  expect(visible("pair-qr")).toBe(false);
  expect(document.activeElement).toBe($("wake-button"));
  const stopped = api.pairing.mock.calls.length + api.pair.mock.calls.length;
  await vi.advanceTimersByTimeAsync(3 * 60 * 60_000);
  expect(api.pairing.mock.calls.length + api.pair.mock.calls.length).toBe(
    stopped,
  );

  // OK shows a fresh code and starts asking again.
  ok();
  await vi.advanceTimersByTimeAsync(0);
  expect(api.pair).toHaveBeenCalled();
  expect(visible("pair-qr")).toBe(true);
  expect($("pair-code").textContent).toBe("555 111");
  await vi.advanceTimersByTimeAsync(10_000);
  expect(api.pairing.mock.calls.length).toBeGreaterThan(stopped);
});

it("leaves the key out of the QR code when the server gives none", async () => {
  api.pairing.mockResolvedValue({
    state: "waiting",
    code: "482193",
    expiresAt: Date.now() + 600_000,
  });
  start();
  await vi.advanceTimersByTimeAsync(0);
  expect($("pair-qr").getAttribute("src")).toBe(
    `/api/qr?path=${encodeURIComponent("/link/482193?via=tv")}`,
  );
});

it("shows a new code on the waiting screen", async () => {
  start();
  await vi.advanceTimersByTimeAsync(0);
  $("new-code").click();
  await vi.advanceTimersByTimeAsync(0);
  expect($("pair-code").textContent).toBe("555 111");
});

it("lets go of a party on the second press, even one it cannot reach", async () => {
  localStorage.setItem("bonfire:tv-party", "KTBMRW");
  api.view.mockRejectedValue(new Error("offline"));
  api.player.mockRejectedValue(new Error("offline"));
  start();
  await vi.advanceTimersByTimeAsync(0);
  // Still finding the party: the waiting screen's button does it.
  expect(visible("new-code")).toBe(true);

  $("new-code").click();
  expect($("new-code").textContent).toMatch(/Press OK again/);
  expect(api.player).not.toHaveBeenCalled();
  // Not confirmed in time: nothing happens.
  await vi.advanceTimersByTimeAsync(6_000);
  expect($("new-code").textContent).toBe("Show a new code");
  expect(api.pair).not.toHaveBeenCalled();

  $("new-code").click();
  $("new-code").click();
  await vi.advanceTimersByTimeAsync(0);
  expect(api.player).toHaveBeenCalledWith("KTBMRW", { type: "release" });
  expect($("pair-code").textContent).toBe("555 111");
  expect(localStorage.getItem("bonfire:tv-party")).toBeNull();
});

it("asks for a second press while a party plays", async () => {
  localStorage.setItem("bonfire:tv-party", "KTBMRW");
  start();
  await vi.advanceTimersByTimeAsync(0);
  expect(visible("new-code-play")).toBe(true);
  // (OK on a focused button clicks it in a real browser: see e2e/tv.e2e.ts.)
  $("new-code-play").click();
  expect($("new-code-play").textContent).toMatch(/Press OK again/);
  expect(visible("play")).toBe(true);
  $("new-code-play").click();
  await vi.advanceTimersByTimeAsync(0);
  expect(api.player).toHaveBeenCalledWith("KTBMRW", { type: "release" });
  expect(visible("pair")).toBe(true);
});
