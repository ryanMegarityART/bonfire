// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import type { RoomView } from "@/server/service";

const link = vi.fn(async () => ({}));
const view = vi.fn<(code: string) => Promise<Partial<RoomView> | null>>();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn() }),
}));
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  roomApi: { view: (code: string) => view(code), link },
}));

const { LinkScreen } = await import("./link-screen");

beforeEach(() => {
  localStorage.clear();
  view.mockReset();
});

/** The one-line warning, whose code is in a span of its own. */
const onlyIf = (text: string) =>
  screen.findByText(
    (_, element) => element?.tagName === "P" && element.textContent === text,
  );
const primary = (element: HTMLElement) =>
  / bg-primary /.test(element.className);

const remember = (code: string, isHost: boolean) =>
  localStorage.setItem("bonfire:last-party", JSON.stringify({ code, isHost }));

it("sends a guest back to their party, never offering one of their own on that TV", async () => {
  remember("KTBMRW", false);
  view.mockResolvedValue({ isHost: false, you: { name: "Ada", waiting: 0 } });
  render(<LinkScreen screenCode="482193" fromTv />);
  expect(
    await screen.findByRole("heading", {
      name: "Only the host can choose the TV",
    }),
  ).toBeVisible();
  expect(
    screen.getByRole("link", { name: "Add songs to party KTBMRW" }),
  ).toHaveAttribute("href", "/room/KTBMRW");
  expect(screen.queryByRole("button")).toBeNull();
});

it("names the TV's code, and makes Not now the easy choice for a link someone sent", async () => {
  remember("KTBMRW", true);
  view.mockResolvedValue({ isHost: true, you: { name: "Host", waiting: 0 } });
  render(<LinkScreen screenCode="482193" />);
  expect(
    await onlyIf("Only do this if the TV in front of you shows 482 193."),
  ).toBeVisible();
  expect(primary(screen.getByRole("link", { name: "Not now" }))).toBe(true);
  expect(
    primary(screen.getByRole("button", { name: "Play it on the TV" })),
  ).toBe(false);
});

it("makes playing the easy choice when the TV's own code brought the phone here", async () => {
  remember("KTBMRW", true);
  view.mockResolvedValue({ isHost: true, you: { name: "Host", waiting: 0 } });
  render(<LinkScreen screenCode="482193" fromTv />);
  expect(
    primary(await screen.findByRole("button", { name: "Play it on the TV" })),
  ).toBe(true);
  expect(primary(screen.getByRole("link", { name: "Not now" }))).toBe(false);
});

it("offers a phone with no party to start one, with the same warning", async () => {
  render(<LinkScreen screenCode="482193" />);
  expect(
    await screen.findByRole("heading", { name: "Start a party on this TV?" }),
  ).toBeVisible();
  expect(
    await onlyIf("Only do this if the TV in front of you shows 482 193."),
  ).toBeVisible();
  expect(screen.getByRole("link", { name: "Not now" })).toHaveAttribute(
    "href",
    "/",
  );
});

it("hands the server the key from the TV's QR code", async () => {
  remember("KTBMRW", true);
  view.mockResolvedValue({ isHost: true, you: { name: "Host", waiting: 0 } });
  render(<LinkScreen screenCode="482193" fromTv screenKey="abc" />);
  fireEvent.click(
    await screen.findByRole("button", { name: "Play it on the TV" }),
  );
  await waitFor(() =>
    expect(link).toHaveBeenCalledWith("KTBMRW", { code: "482193", key: "abc" }),
  );
});
